export type CertificateSummary = {
  id: string;
  kind: "course" | "mock";
  sourceId: string;
  title: string;
  candidateName: string;
  issuedAt: string;
  rank: number | null;
  delivery: "pending" | "sending" | "sent" | "failed";
};
export type CourseCertificateStatus = {
  courseId: string;
  title: string;
  lastVideoId: string | null;
  remaining: number;
  endsAt: string | null;
  eligible: boolean;
};
