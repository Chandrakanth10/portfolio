import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { PageTitle, Section } from '../components/Shell.jsx'
import { Rows, Row, Bullets } from '../components/Row.jsx'
import { Tags, Tag, Tile } from '../components/Chip.jsx'
import Rich from '../components/Rich.jsx'
import TimelineEntry from '../components/Timeline.jsx'
import { roles, education, skills } from '../content/work.js'

function Entry({ id, logo, name, tag, title, date, current, order, children }) {
  return (
    <TimelineEntry id={id} logo={logo} current={current} order={order}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-[.1rem]">
        <div>
          <div className="flex flex-wrap items-center gap-x-[.6rem] gap-y-[.15rem]">
            <h3 className="text-base font-medium text-fg group-target:text-accent">{name}</h3>
            {tag && <Tag>{tag}</Tag>}
          </div>
          <p className="text-[.8125rem] leading-[1.6] text-soft max-[34rem]:text-sm">{title}</p>
        </div>
        <p className="flex flex-wrap items-center gap-x-[.6rem] gap-y-[.3rem] pt-[.15rem] text-[.8125rem] leading-[1.6] whitespace-nowrap text-muted max-[34rem]:basis-full max-[34rem]:pt-0 max-[34rem]:whitespace-normal">
          <span>{date}</span>
          {current && <Tag accent>Now</Tag>}
        </p>
      </div>
      {children}
    </TimelineEntry>
  )
}

const sections = { experience: 'Experience', education: 'Education', skills: 'Skills' }

// Opened at its top, the page's parts arrive in turn (index.css): the title, then each
// heading and entry in the order below. Opened at a line, everything is in place at once,
// so that the browser's jump there measures the page as it will stand.
const order = {
  experience: 1,
  roles: 2,
  education: 2 + roles.length,
  schools: 3 + roles.length,
  skills: 3 + roles.length + education.length,
}

// The outline's lines, in page order: each section, with the jobs under Experience.
const outline = [
  { id: 'experience', name: sections.experience },
  ...roles.map((role) => ({ id: role.id, name: role.short ?? role.company, logo: role.logo })),
  { id: 'education', name: sections.education },
  { id: 'skills', name: sections.skills },
]
const outlineIds = outline.map((item) => item.id)
const hashId = () => {
  const id = location.hash.slice(1)
  return outlineIds.includes(id) ? id : null
}
const subscribeHash = (change) => {
  window.addEventListener('hashchange', change)
  return () => window.removeEventListener('hashchange', change)
}

const lineClass =
  'group flex items-center gap-[.5em] border-l border-chip-border py-[.22rem] hover:text-fg aria-[current=true]:text-fg'
const logoClass =
  'flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-[.1875rem] opacity-55 group-hover:opacity-100 group-aria-[current=true]:opacity-100'
// A line's change of colour, and its logo's, fades in only once the page has first come to
// rest: before that, a load at a line would fade from the line the page's HTML marks.
const lineFade = 'transition-colors duration-150'
const logoFade = 'transition-opacity duration-150'

// The line the scroll position marks. A line becomes the current one when the top of its
// section or job comes up to a reading line a little under the bar. The page's last ones
// cannot scroll that high, so each becomes current early enough to leave every line after
// it some scrolling of its own (`gap`) before the page ends.
function spot() {
  const root = document.documentElement
  const style = getComputedStyle(root)
  const rem = parseFloat(style.fontSize)
  const bar = parseFloat(style.getPropertyValue('--bar-height')) || 0
  const max = root.scrollHeight - window.innerHeight
  if (max <= 0) return outlineIds[0]
  const gap = Math.min(2 * rem, max / outlineIds.length)
  // Going back from the last line, `from` is where the page is when a line becomes current.
  let from = max
  for (let i = outlineIds.length - 1; i > 0; i--) {
    const top = document.getElementById(outlineIds[i]).getBoundingClientRect().top
    from = Math.min(window.scrollY + top - bar - 4 * rem, from - gap)
    if (window.scrollY >= from) return outlineIds[i]
  }
  return outlineIds[0]
}

// Whether the page stands where a jump to a line leaves it: the line's top under the bar,
// or the page's end when it cannot scroll that far.
function reached(id) {
  const root = document.documentElement
  const target = document.getElementById(id)
  const top =
    target.getBoundingClientRect().top -
    parseFloat(getComputedStyle(root).scrollPaddingTop) -
    parseFloat(getComputedStyle(target).scrollMarginTop)
  return Math.abs(top) < 2 || (top > 0 && window.scrollY >= root.scrollHeight - window.innerHeight - 2)
}

// Each line's top in the outline and its height, by id. While the outline is not shown its
// lines have no size, and there is nothing to measure (null).
function measure(box) {
  const top = box.getBoundingClientRect().top
  const lines = {}
  for (const link of box.querySelectorAll('a')) {
    const rect = link.getBoundingClientRect()
    if (!rect.height) return null
    lines[link.hash.slice(1)] = { top: rect.top - top, height: rect.height }
  }
  return lines
}

// Moves the accent mark onto a line, as last measured. While the outline is not shown the
// mark stays as it is.
function place(mark, lines, id) {
  if (!lines) return
  mark.style.transform = `translateY(${lines[id].top}px)`
  mark.style.height = `${lines[id].height}px`
}

// "On this page", in the left margin of a wide window.
function Outline() {
  const [current, setCurrent] = useState(null)
  // Until the page first comes to rest the address's line is the current one. A render with
  // no address (on a server) reads none, so it draws the same as the browser's first render.
  const fromAddress = useSyncExternalStore(subscribeHash, hashId, () => null)
  const shown = current ?? fromAddress ?? 'experience'
  // With text enlarged on its own, the margin can be too narrow for the outline; it then
  // hides, so that no link takes keyboard focus where it cannot be seen.
  const links = useRef(null)
  const mark = useRef(null)
  const [fits, setFits] = useState(true)
  // Whether the page has first come to rest (see lineFade).
  const [rested, setRested] = useState(false)
  // The lines as measured (see measure), and the line shown, for the listeners below.
  const lines = useRef(null)
  const at = useRef(shown)

  useLayoutEffect(() => {
    lines.current = measure(links.current)
  }, [])

  useLayoutEffect(() => {
    at.current = shown
    place(mark.current, lines.current, shown)
  }, [shown])

  useEffect(() => {
    // A clicked line, or the one named in the address, is held as the current one: while
    // the page is on its way there (`seen` is null), and then for as long as the scroll
    // position marks the line it marked on arrival (`seen`).
    let held = hashId() ? { id: hashId(), seen: null } : null
    let timer
    // The line last made current: making it current again would only draw the outline anew.
    let chosen = null
    const choose = (id) => {
      if (id === chosen) return
      chosen = id
      setCurrent(id)
    }
    // The page has arrived once it has stood still for a moment: a glide is many scrolls,
    // a jump is one, and a line already in place is none. The hold lasts only if the page
    // did go to the line; after Back, Forward or a reload it can stand somewhere else.
    const arrive = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (held && reached(held.id)) {
          held.seen = spot()
          choose(held.id)
        } else {
          held = null
          choose(spot())
        }
        setRested(true)
      }, 150)
    }
    const onScroll = () => {
      // While the outline is not shown, which line it marks does not matter: a resize that
      // shows it marks the line where the page stands.
      if (!lines.current) return
      if (held && !held.seen) return arrive()
      const next = spot()
      if (held && next === held.seen) return
      held = null
      choose(next)
    }
    const onClick = (event) => {
      const link = event.target.closest('a')
      // A click that opens the line in another tab or window moves nothing here.
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      held = { id: link.hash.slice(1), seen: null }
      choose(held.id)
      arrive()
    }
    // Back and Forward between jumps; the mark waits to see where the page comes to rest.
    const onHash = () => {
      const id = hashId()
      if (!id) return
      held = { id, seen: null }
      arrive()
    }
    // The lines are measured again when the outline's size or the window's changes.
    const onSize = () => {
      setFits(box.getBoundingClientRect().left >= 0)
      lines.current = measure(box)
      place(mark.current, lines.current, at.current)
    }
    const onResize = () => {
      held = null
      onSize()
      choose(spot())
    }
    const box = links.current
    const observer = new ResizeObserver(onSize)
    observer.observe(box)
    // Once the page has loaded: one opened at a line is on its way there, and any other
    // marks the line where it stands.
    if (document.readyState === 'complete') arrive()
    else window.addEventListener('load', arrive, { once: true })
    box.addEventListener('click', onClick)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    window.addEventListener('hashchange', onHash)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      window.removeEventListener('load', arrive)
      box.removeEventListener('click', onClick)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  const jobCurrent = roles.some((role) => role.id === shown)

  // z-1 paints the outline after the column, which then draws exactly as without it;
  // with z-auto, Chrome composites the positioned parts painted after a sticky box.
  // The outline keeps its place in the margin: its offset from the column is the 1.75rem
  // gap plus the 5.5rem that Shell's narrow column moves right.
  return (
    <nav
      aria-label="On this page"
      className="sticky top-[calc(var(--bar-height,0px)+2.1rem)] z-1 hidden h-0 min-[88rem]:block"
    >
      <div
        ref={links}
        className={`absolute top-8 right-[calc(100%+7.25rem)] grid w-32 text-[.8125rem] leading-[1.5] ${fits ? '' : 'invisible'}`}
      >
        <span
          ref={mark}
          aria-hidden="true"
          className="absolute top-0 left-0 border-l border-accent transition-[transform,height] duration-200 ease-out motion-reduce:transition-none"
        />
        {outline.map((item) => {
          const indent = item.logo ? 'pl-7' : 'pl-[.9rem]'
          const space = item.id === 'education' || item.id === 'skills' ? 'mt-[.55rem]' : ''
          const colour = item.id === 'experience' && jobCurrent ? 'text-soft' : 'text-muted'
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={item.id === shown ? 'true' : undefined}
              className={`${lineClass} ${indent} ${space} ${colour} ${rested ? lineFade : ''}`}
            >
              {item.logo && <Tile logo={item.logo} className={`${logoClass} ${rested ? logoFade : ''}`} />}
              {item.name}
            </a>
          )
        })}
      </div>
    </nav>
  )
}

export default function Work() {
  return (
    <>
      <PageTitle>Work</PageTitle>
      <Outline />

      <Section id="experience" title={sections.experience} loose order={order.experience}>
        <ol role="list">
          {roles.map((role, i) => (
            <Entry
              key={role.id}
              order={order.roles + i}
              id={role.id}
              logo={role.logo}
              name={role.company}
              tag={role.tag}
              title={role.title}
              date={role.date}
              current={role.current}
            >
              <Bullets items={role.bullets} />
            </Entry>
          ))}
        </ol>
      </Section>

      <Section id="education" title={sections.education} loose order={order.education}>
        <ol role="list">
          {education.map((school, i) => (
            <Entry
              key={school.id}
              order={order.schools + i}
              id={school.id}
              logo={school.logo}
              name={school.school}
              title={school.degree}
              date={school.date}
            >
              {school.notes.map((note, i) => (
                <p key={i} className="mt-2 text-[.8125rem] leading-[1.7] text-soft max-[34rem]:text-sm">
                  <Rich parts={note} />
                </p>
              ))}
            </Entry>
          ))}
        </ol>
      </Section>

      <Section id="skills" title={sections.skills} loose order={order.skills}>
        <Rows variant="tight">
          {skills.map((group, i) => (
            <Row key={group.group} order={order.skills + i} label={group.group}>
              <Tags items={group.items} />
            </Row>
          ))}
        </Rows>
      </Section>
    </>
  )
}
