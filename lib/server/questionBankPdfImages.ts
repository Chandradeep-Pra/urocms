import "server-only";

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import sharp from "sharp";

const excluded = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) excluded.addSubnet(address, prefix, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) {
  excluded.addSubnet(address, prefix, "ipv6");
}

export function isPublicImageAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !excluded.check(address, "ipv4");
  return family === 6 && globalV6.check(address, "ipv6") && !excluded.check(address, "ipv6");
}

export function parsePdfImageUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new Error("Use a public HTTPS image URL.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || (isIP(host) && !isPublicImageAddress(host))) {
    throw new Error("Use a public HTTPS image URL.");
  }
  return url;
}

export function questionBankPdfImageDeliveryUrl(value: string) {
  const url = parsePdfImageUrl(value);
  if (url.hostname !== "res.cloudinary.com" || !/\.hei[cf]$/i.test(url.pathname)) return url.href;
  const segments = url.pathname.split("/");
  if (segments[2] !== "image" || segments[3] !== "upload" || segments[4]?.startsWith("s--")) return url.href;
  // Cloudinary can decode HEVC originals; Sharp's prebuilt binaries cannot.
  // Insert after existing transformations and before the versioned public ID.
  const version = segments.findIndex((segment, index) => index >= 4 && /^v\d+$/.test(segment));
  segments.splice(version >= 4 ? version : 4, 0, "c_limit,w_1600,h_1800,f_png");
  url.pathname = segments.join("/");
  return url.href;
}

async function downloadImage(value: string, signal: AbortSignal, redirects = 0, base?: URL): Promise<Buffer> {
  signal.throwIfAborted();
  const url = parsePdfImageUrl(base ? new URL(value, base).href : value);
  const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicImageAddress(address))) {
    throw new Error("Use a public HTTPS image URL.");
  }
  // Pin the validated DNS result, including on redirects, to prevent rebinding.
  const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  };
  return new Promise((resolve, reject) => {
    const req = request(url, {
      lookup: pinnedLookup,
      agent: false,
      signal,
      headers: { Accept: "image/*", "User-Agent": "Urologics-PDF-Export" },
    }, response => {
      response.on("error", reject);
      if ([301, 302, 303, 307, 308].includes(response.statusCode || 0) && response.headers.location) {
        response.resume();
        if (redirects >= 3) return reject(new Error("Too many image redirects."));
        downloadImage(response.headers.location, signal, redirects + 1, url).then(resolve, reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error("Image could not be downloaded."));
      }
      const chunks: Buffer[] = [];
      let length = 0;
      response.on("data", (chunk: Buffer) => {
        length += chunk.length;
        if (length > 10 * 1024 * 1024) response.destroy(new Error("Image is larger than 10 MB."));
        else chunks.push(chunk);
      });
      response.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.end();
  });
}

export type PdfImage = { data: Buffer; width: number; height: number };

export async function loadQuestionBankPdfImage(url: string, signal: AbortSignal): Promise<PdfImage> {
  const data = await downloadImage(questionBankPdfImageDeliveryUrl(url), AbortSignal.any([signal, AbortSignal.timeout(12_000)]));
  const converted = await sharp(data, { limitInputPixels: 40_000_000, animated: false })
    .rotate().resize({ width: 1600, height: 1800, fit: "inside", withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true });
  return { data: converted.data, width: converted.info.width, height: converted.info.height };
}
