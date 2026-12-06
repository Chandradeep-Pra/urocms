"use client"

import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import styles from "./LoginPanel.module.css"

// Keep labels, inputs, and their validation messages together on each page.
const itemSelector = "[data-form-item]"

export default function AuthFormPages({ children }: { children: ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLElement[][]>([])
  const current = useRef(0)
  const [position, setPosition] = useState({ page: 1, count: 1 })

  function showPage(index: number) {
    current.current = index
    pages.current.forEach((items, page) => {
      for (const item of items) item.hidden = page !== index
    })
    const count = pages.current.length
    setPosition(previous => previous.page === index + 1 && previous.count === count
      ? previous : { page: index + 1, count })
  }

  useLayoutEffect(() => {
    const section = sectionRef.current!
    const frame = frameRef.current!
    const content = contentRef.current!
    let seenAlert: Element | null = null

    function fit() {
      const items = Array.from(content.querySelectorAll<HTMLElement>(itemSelector))
      if (!items.length) return
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const focused = active?.closest<HTMLElement>(itemSelector)
      const alert = content.querySelector('[role="alert"], [role="status"]')
      const anchor = (alert !== seenAlert && alert) || focused || pages.current[current.current]?.[0]
      seenAlert = alert

      for (const item of items) item.hidden = false
      section.removeAttribute("data-paged")
      const groups: HTMLElement[][] = [[]]
      if (content.offsetHeight <= frame.clientHeight) {
        groups[0] = items
      } else {
        section.setAttribute("data-paged", "")
        // Measure the rendered controls, including wrapped labels and errors.
        // At most seven fields are measured, only when content or available space changes.
        for (const item of items) item.hidden = true
        let group = groups[0]
        for (const item of items) {
          item.hidden = false
          if (group.length && content.offsetHeight > frame.clientHeight) {
            for (const previous of group) previous.hidden = true
            group = []
            groups.push(group)
          }
          group.push(item)
        }
      }

      pages.current = groups
      const index = groups.findIndex(group => group.some(item => anchor && item.contains(anchor)))
      showPage(index >= 0 ? index : Math.min(current.current, groups.length - 1))
      if (active && section.contains(active) && active.offsetHeight && active !== document.activeElement) {
        active.focus({ preventScroll: true })
      }
    }

    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(section)
    resize.observe(content)
    const changes = new MutationObserver(fit)
    changes.observe(content, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-invalid", "class"] })
    return () => { resize.disconnect(); changes.disconnect() }
  }, [])

  return (
    <section ref={sectionRef} aria-labelledby="account-title" className={styles.formPane}>
      <div ref={frameRef} className={styles.formFrame}>
        <div ref={contentRef} className={styles.formContent} onSubmitCapture={event => {
          const form = event.target as HTMLFormElement
          const submit = form.querySelector<HTMLElement>('[type="submit"]')
          if (submit?.hidden && current.current < pages.current.length - 1) {
            event.preventDefault()
            event.stopPropagation()
            showPage(current.current + 1)
            return
          }
          requestAnimationFrame(() => {
            const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]')
            const index = pages.current.findIndex(group => group.some(item => invalid && item.contains(invalid)))
            if (index >= 0) {
              showPage(index)
              invalid?.focus({ preventScroll: true })
            }
          })
        }}>
          {children}
        </div>
      </div>
      <nav className={styles.pageNav} aria-label="Form pages">
        <button type="button" disabled={position.page <= 1} onClick={() => showPage(current.current - 1)}>Back</button>
        <span aria-live="polite">{position.page} of {position.count}</span>
        <button type="button" disabled={position.page >= position.count} onClick={() => showPage(current.current + 1)}>Next</button>
      </nav>
    </section>
  )
}
