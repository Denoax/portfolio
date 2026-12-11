import { pairedReelLayout } from '../core/pairedReel'
import PortfolioGravity from './rare/PortfolioGravity'
import { ProfileActivity } from './rare/ProfileActivity'
import { PaneCloseButton } from './PaneCloseButton'
import { createPortal } from 'react-dom'
import { useNonmodalDialog } from '../hooks/useNonmodalDialog'
import { restoreFocus } from '../core/restoreFocus'
import { useGlassDialogMotion } from '../hooks/useGlassDialogMotion'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type { RefObject, KeyboardEvent, MouseEvent } from 'react'
import {
  activeMenuView,
  menuViews,
  restoredProgress,
  scrollProgress,
} from '../core/menuReel'
import type { MenuPresentation } from '../core/menuReel'
import { PreviewPlayback } from '../core/previewPlayback'
import type { Project } from '../content/projects'
import { useAnchoredProjects } from '../hooks/useAnchoredProjects'
import { deferScrollSnap } from '../core/deferScrollSnap'
import { createReelSnapTracker, updateReelSnap } from '../core/reelSnap'

export function SelectionHub({
  staticView,
  notice,
  aligning,
  active,
  presentation,
  actionRef,
  onResource,
  onProjectHelp,
  helpOpen,
  indexRequest,
  dismissIndexRequest,
  hidden,
  onIndexChange,
  onIntroEnter,
  selectionEpoch,
  previews,
  onCue,
  navGroup,
}: {
  staticView: boolean
  notice: string
  aligning: boolean
  active: boolean
  presentation: RefObject<MenuPresentation>
  actionRef: RefObject<HTMLElement | null>
  onResource: (project: Project) => void
  onProjectHelp: (project: Project, trigger: HTMLButtonElement) => void
  helpOpen: boolean
  indexRequest: number
  dismissIndexRequest: number
  hidden: boolean
  onIndexChange: (open: boolean) => void
  onIntroEnter: () => void
  selectionEpoch: number
  previews: PreviewPlayback
  onCue: (cue: import('../audio/InterfaceAudio').SoundCue) => void
  navGroup: RefObject<HTMLDivElement | null>
}) {
  const scroll = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null)
  const indexDialog = useRef<HTMLDialogElement>(null)
  const [indexOpen, setIndexOpen] = useState(false)
  const pendingSelection = useRef<{
    id: string
    token: number
    fromIntro: boolean
  } | null>(null)
  const selectionSequence = useRef(0)
  const indexTrigger = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    pendingSelection.current = null
    selectionSequence.current++
  }, [selectionEpoch])
  const helpSnap = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    const element = scroll.current
    if (active || hidden || !element) return
    // Native smooth scroll otherwise continues behind the modal while its
    // scroll handler is paused. Freeze at the actual offset without rounding.
    helpSnap.current?.()
    helpSnap.current = deferScrollSnap(element, element.style.scrollSnapType)
    element.scrollTo({ top: element.scrollTop, behavior: 'instant' })
  }, [active, hidden])
  useEffect(() => () => helpSnap.current?.(), [])
  const closeIndex = () => {
    onCue('cancel')
    setIndexOpen(false)
    onIndexChange(false)
    indexDialog.current?.close()
    if (pendingSelection.current?.fromIntro) onIntroEnter()
    else if (indexDialog.current?.contains(document.activeElement))
      restoreFocus(
        indexTrigger.current,
        matchMedia('(max-width:899px)').matches
          ? '.utility-toggle'
          : '#projects-trigger',
      )
  }
  const dismissIndex = useGlassDialogMotion(
    indexDialog,
    indexOpen,
    closeIndex,
    indexTrigger,
  )
  useEffect(() => {
    if (!indexRequest) return
    pendingSelection.current = null
    selectionSequence.current++
    indexTrigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    setIndexOpen(true)
    onIndexChange(true)
    // The shared nonmodal owner opens after this state commit.
  }, [indexRequest])
  useEffect(() => () => onIndexChange(false), [])
  useNonmodalDialog(indexDialog, indexOpen, dismissIndex, indexTrigger)
  useAnchoredProjects(indexDialog, navGroup, indexOpen)
  useEffect(() => {
    if (!dismissIndexRequest) return
    // Entry closes ordinary panes after a Projects row has already closed
    // its own pane. Preserve that accepted ticket until the hub is eligible.
    if (indexOpen) {
      pendingSelection.current = null
      selectionSequence.current++
    }
    setIndexOpen(false)
    onIndexChange(false)
  }, [dismissIndexRequest])
  const mediaTarget = useRef<HTMLElement | null>(null)
  const mediaHit = useRef<HTMLDivElement>(null)
  const [mediaEligible, setMediaEligible] = useState(false)
  const [glyphBudget, setGlyphBudget] = useState(() =>
    innerWidth < 720 ? 64 : 96,
  )
  const touchPreview = useRef<string | null>(null)
  const selectionPlayed = useRef<string | null>(null)
  const gesture = useRef({
    x: 0,
    y: 0,
    dragged: false,
    project: null as Project | null,
  })
  const scrolledAt = useRef(-Infinity),
    pointer = useRef({ x: NaN, y: NaN })
  const [view, setView] = useState(() =>
    activeMenuView(
      restoredProgress(
        presentation.current.savedProjectId,
        presentation.current.savedOffset,
        menuViews.map((p) => p.id),
      ),
    ),
  )
  const preview = useSyncExternalStore(previews.subscribe, previews.getSnapshot)
  const project = menuViews[view],
    playing =
      preview.projectId === project.id &&
      ['playing', 'paused', 'gif'].includes(preview.state)
  // Native cards keep one owner throughout approach, selection and departure.
  // The selected hit target is derived from the same stable card registry.
  useLayoutEffect(() => {
    const target =
      project.presentation === 'media'
        ? mediaHit.current
        : (presentation.current.nativeTargets.get(project.id) ?? null)
    mediaTarget.current = target
    presentation.current.mediaTarget = target
  }, [project.id, presentation])
  useLayoutEffect(() => {
    if (!staticView) return
    const paint = () => {
      const bounds = pairedReelLayout(innerWidth, innerHeight).text
      for (const [id, node] of presentation.current.textTargets) {
        const current = id === menuViews[view].id
        Object.assign(node.style, {
          left: `${bounds.x - bounds.width / 2}px`,
          top: `${bounds.y - bounds.height / 2}px`,
          width: `${bounds.width}px`,
          height: `${bounds.height}px`,
          transform: 'none',
          opacity: current ? '1' : '0',
          visibility: current ? 'visible' : 'hidden',
        })
        node.style.setProperty(
          '--text-slot-left',
          `${bounds.x - bounds.width / 2}px`,
        )
        node.style.setProperty(
          '--text-slot-top',
          `${bounds.y - bounds.height / 2}px`,
        )
        node.style.setProperty('--text-slot-width', `${bounds.width}px`)
        node.style.setProperty('--text-slot-height', `${bounds.height}px`)
      }
    }
    paint()
    window.addEventListener('resize', paint)
    return () => window.removeEventListener('resize', paint)
  }, [staticView, view, presentation])
  useLayoutEffect(() => {
    if (!staticView) return
    for (const target of presentation.current.nativeTargets.values()) {
      target.dataset.ready = 'false'
      target.style.opacity = '0'
      target.style.visibility = 'hidden'
    }
    const current = mediaTarget.current
    if (!current) return
    current.style.opacity = '1'
    current.style.visibility = 'visible'
    const art = scroll.current!.querySelector<HTMLElement>(
      '.menu-static-art, .menu-static-geometry',
    )
    if (!art) {
      const target = mediaTarget.current!
      Object.assign(target.style, {
        left: '',
        top: '',
        width: '',
        height: '',
        transform: 'none',
      })
      target.dataset.ready = 'true'
      return
    }
    const fitTarget = () => {
      let bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
      if (project.presentation === 'activity') {
        const { x, y, width, height } = pairedReelLayout(innerWidth, innerHeight).profile
        bounds = { left: x - width / 2, top: y - height / 2, width, height }
      } else bounds = art.getBoundingClientRect()
      const parent = stage.current!.getBoundingClientRect()
      const target = mediaTarget.current!
      target.style.transform = 'none'
      Object.assign(target.style, {
        left: `${bounds.left - parent.left}px`,
        top: `${bounds.top - parent.top}px`,
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
      })
      target.dataset.ready = 'true'
    }
    const observer = new ResizeObserver(fitTarget)
    observer.observe(art)
    fitTarget()
    window.addEventListener('resize', fitTarget)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fitTarget)
    }
  }, [staticView, view])
  useLayoutEffect(() => {
    const element = scroll.current!,
      state = presentation.current
    state.scrollElement = element
    state.mediaTarget = mediaTarget.current
    state.target = restoredProgress(
      state.savedProjectId,
      state.savedOffset,
      menuViews.map((p) => p.id),
    )
    state.saved = state.target
    state.rendered = state.target
    state.settledId = null
    let previousWidth = element.clientWidth,
      previousHeight = element.clientHeight
    const restore = () => {
      setGlyphBudget(innerWidth < 720 ? 64 : 96)
      if (
        previousWidth !== element.clientWidth ||
        previousHeight !== element.clientHeight
      ) {
        previews.stop()
        previousWidth = element.clientWidth
        previousHeight = element.clientHeight
      }
      element.scrollTop =
        state.target * Math.max(0, element.scrollHeight - element.clientHeight)
    }
    const restoreSnap = state.savedOffset
      ? deferScrollSnap(element, element.style.scrollSnapType)
      : null
    // Disable snap before writing the fractional pose; otherwise the browser
    // can queue a rounded snap even after scroll-snap-type becomes none.
    restore()
    const observer = new ResizeObserver(restore)
    observer.observe(element)
    return () => {
      observer.disconnect()
      restoreSnap?.()
      state.mediaTarget = null
      state.scrollElement = null
    }
  }, [presentation, previews])
  const readScroll = () => {
    if (!active) return
    previews.stop()
    touchPreview.current = null
    presentation.current.hovered = false
    scrolledAt.current = performance.now()
    const element = scroll.current!,
      state = presentation.current
    const target = scrollProgress(
        element.scrollTop,
        element.scrollHeight,
        element.clientHeight,
      ),
      next = activeMenuView(target)
    if (
      selectionPlayed.current && menuViews[next].id !== selectionPlayed.current
    )
      selectionPlayed.current = null
    state.target = target
    state.settledId = null
    state.saved = target
    state.selectedId = menuViews[next].id
    state.savedProjectId = state.selectedId
    state.savedOffset = target * Math.max(0, menuViews.length - 1) - next
    if (staticView) state.rendered = target
    setView((previous) => (previous === next ? previous : next))
  }
  const select = (index: number, silent = false) => {
    if (!active && !indexOpen) return
    if (!silent) onCue('activate')
    previews.stop()
    presentation.current.hovered = false
    const next = menuViews[index],
      state = presentation.current
    state.settledId = null
    if (staticView) {
      state.target = index / Math.max(1, menuViews.length - 1)
      state.saved = state.target
      state.selectedId = state.savedProjectId = next.id
      state.savedOffset = 0
      state.rendered = state.target
      setView(index)
    }
    scroll.current!.scrollTo({
      top:
        (index / Math.max(1, menuViews.length - 1)) *
        Math.max(
          0,
          scroll.current!.scrollHeight - scroll.current!.clientHeight,
        ),
      behavior: staticView ? 'instant' : 'smooth',
    })
  }
  useLayoutEffect(() => {
    const state = presentation.current
    state.scrollReelBy = (delta) => {
      if (!active || hidden || presentation.current.paused) return
      scroll.current?.scrollBy({ top: delta, behavior: 'instant' })
    }
    state.selectProject = (id, silent) => {
      const index = menuViews.findIndex((item) => item.id === id)
      if (index < 0) return
      if (hidden) {
        pendingSelection.current = {
          id,
          token: ++selectionSequence.current,
          fromIntro: true,
        }
        onIntroEnter()
      } else select(index, silent)
    }
    return () => {
      state.selectProject = null
      state.scrollReelBy = null
    }
  })
  useLayoutEffect(() => {
    const ticket = pendingSelection.current
    if (!active || indexOpen || !ticket) return
    const index = menuViews.findIndex((item) => item.id === ticket.id)
    pendingSelection.current = null
    if (index < 0 || ticket.token !== selectionSequence.current) return
    select(index)
    // Reconcile after eligibility against native dimensions, then focus only
    // once this request's visible reel pose settles. No duration-based timer.
    readScroll()
    let frame = 0
    const focusSelected = () => {
      if (
        ticket.token !== selectionSequence.current ||
        presentation.current.paused
      )
        return
      if (
        Math.abs(
          presentation.current.rendered - index / (menuViews.length - 1),
        ) > 0.003
      ) {
        frame = requestAnimationFrame(focusSelected)
      } else actionRef.current?.focus({ preventScroll: true })
    }
    frame = requestAnimationFrame(focusSelected)
    return () => cancelAnimationFrame(frame)
  }, [active, indexOpen])
  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.defaultPrevented ||
      event.target !== event.currentTarget ||
      !active
    )
      return
    const last = menuViews.length - 1
    const keys: Record<string, number> = {
      ArrowDown: Math.min(last, view + 1),
      PageDown: Math.min(last, view + 1),
      ArrowUp: Math.max(0, view - 1),
      PageUp: Math.max(0, view - 1),
      Home: 0,
      End: last,
    }
    if (event.key in keys) {
      event.preventDefault()
      select(keys[event.key])
    }
  }
  const hover = (x: number, y: number) => {
    const moved = x !== pointer.current.x || y !== pointer.current.y
    pointer.current = { x, y }
    if (
      moved &&
      active &&
      !presentation.current.reduced &&
      performance.now() - scrolledAt.current > 180 &&
      matchMedia('(hover:hover) and (pointer:fine)').matches
    ) {
      presentation.current.hovered = true
      if (project.presentation === 'media' && !project.playOnSelection)
        previews.start(project)
    }
  }
  const actionHref = project.action.href
  const openProject = (
    event: MouseEvent<HTMLAnchorElement>,
    media = false,
    clicked = project,
  ) => {
    if (
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return
    event.preventDefault()
    if (
      !active ||
      clicked.id !== menuViews[view].id ||
      (media && gesture.current.dragged)
    )
      return
    onResource(
      media && event.detail > 0
        ? (gesture.current.project ?? clicked)
        : clicked,
    )
  }
  // Eligibility is recomputed after a native scroll settles, including a
  // new card beneath a stationary pointer. Foreground panes suppress only the
  // actually occluded target; normal pane state never disables every decoder.
  useEffect(() => {
    let raf = 0,
      eligible = false
    const snap = createReelSnapTracker()
    const sync = () => {
      const target = mediaTarget.current,
        m = presentation.current
      const native = scroll.current
      const locked =
        active && !hidden && !document.hidden && native
          ? updateReelSnap(
              snap,
              native.scrollTop,
              native.scrollHeight - native.clientHeight,
              m.rendered,
              menuViews.length,
              performance.now(),
            )
          : null
      m.settledId = locked === null ? null : menuViews[locked].id
      const settled =
        active &&
        !hidden &&
        !document.hidden &&
        target?.dataset.ready === 'true' &&
        performance.now() - scrolledAt.current > 180
      if (Boolean(settled) !== eligible) {
        eligible = Boolean(settled)
        setMediaEligible(eligible)
      }
      const hit = Number.isFinite(pointer.current.x)
        ? document.elementFromPoint(pointer.current.x, pointer.current.y)
        : null
      const exposed = Boolean(hit && target?.contains(hit))
      const focused = Boolean(target?.contains(document.activeElement))
      const hovered = Boolean(
        settled && (exposed || focused || touchPreview.current === project.id),
      )
      m.hovered = hovered
      if (project.playOnSelection) {
        // A pane can delay the first play, but closing it or restoring a tab
        // cannot play an already consumed selection again.
        if (
          settled &&
          m.settledId === project.id &&
          !m.reduced &&
          selectionPlayed.current !== project.id &&
          !document.querySelector('dialog[open],.portfolio-nav-shell--open')
        ) {
          selectionPlayed.current = project.id
          previews.start(project, 'selection')
        }
      } else if (hovered && project.presentation === 'media' && !m.reduced) {
        previews.start(project)
      } else previews.stopHover()
      raf = requestAnimationFrame(sync)
    }
    sync()
    const visibility = () => {
      if (!document.hidden) return
      presentation.current.settledId = null
      // A tab switch retires intent as well as the decoder. Returning cannot
      // start a fresh video from a stale pointer coordinate or touch tap.
      pointer.current = { x: NaN, y: NaN }
      touchPreview.current = null
      presentation.current.hovered = false
      previews.stop()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [active, hidden, project.id, previews, presentation])
  return (
    <main
      className="selection-hub"
      aria-label="Public projects"
      data-static={staticView}
      data-previewing={playing}
      data-media-kind={project.kind}
      data-theme={project.accent}
      aria-hidden={hidden}
      style={{ '--project-accent': project.accent } as React.CSSProperties}
    >
      <div
        className="menu-scroll"
        ref={scroll}
        onScroll={readScroll}
        onKeyDown={navigate}
        tabIndex={active ? 0 : -1}
        inert={!active}
        aria-label={`${menuViews.length} public projects. Scroll or use arrow keys.`}
      >
        {staticView && project.presentation !== 'media' && (
          <div className="menu-static-geometry" aria-hidden="true" />
        )}
        {project.presentation === 'media' &&
          (staticView || preview.state === 'gif') && (
            <picture
              key={preview.generation}
              className="menu-static-art"
              data-emphasis={presentation.current.hovered}
              aria-hidden="true"
            >
              {preview.state !== 'gif' && (
                <source
                  media="(max-width:719px) and (min-height:601px)"
                  srcSet={project.portrait}
                />
              )}
              <img
                src={
                  preview.projectId === project.id && preview.state === 'gif'
                    ? matchMedia('(max-width:719px) and (min-height:601px)')
                        .matches
                      ? project.portraitGif
                      : project.gif
                    : project.image
                }
                alt=""
              />
            </picture>
          )}
        {project.presentation === 'media' &&
          staticView &&
          playing &&
          previews.video && <StaticPreview video={previews.video} />}
        <div className="menu-stage" ref={stage} inert={!active}>
          <div
            className={`menu-projected-target ${project.presentation === 'media' ? 'menu-preview-target' : ''}`}
            ref={mediaHit}
            hidden={project.presentation !== 'media'}
            data-project-id={project.id}
            data-smoke-target={
              project.presentation === 'media' ? 'media' : undefined
            }
            data-ready={staticView ? 'true' : undefined}
            onPointerMove={(event) => {
              if (event.pointerType === 'mouse') hover(event.clientX, event.clientY)
            }}
            onPointerLeave={() => {
              pointer.current = { x: NaN, y: NaN }
              touchPreview.current = null
              presentation.current.hovered = false
              previews.stopHover()
            }}
          >
            <a
              href={actionHref}
              className="menu-media-action"
              aria-label={`${project.previewMotion ? 'Preview or open' : 'Open'} ${project.title}`}
              aria-description={project.playOnSelection
                ? 'Use Replay preview to play the entrance again. On touch, tap once to preview and again to open.'
                : project.previewMotion
                  ? 'Hover or focus to preview. On touch, tap once to preview and again to open.'
                  : 'Open this project’s resource.'}
              onPointerDown={(event) => {
                gesture.current = {
                  x: event.clientX,
                  y: event.clientY,
                  dragged: false,
                  project,
                }
              }}
              onPointerMove={(event) => {
                if (
                  event.buttons &&
                  Math.hypot(
                    event.clientX - gesture.current.x,
                    event.clientY - gesture.current.y,
                  ) > 8
                )
                  gesture.current.dragged = true
              }}
              onFocus={() => {
                if (!presentation.current.reduced) {
                  presentation.current.hovered = true
                  if (!project.playOnSelection) previews.start(project)
                }
              }}
              onBlur={() => {
                touchPreview.current = null
                presentation.current.hovered = false
                previews.stopHover()
              }}
              onClick={(event) => {
                if (
                  event.button ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return
                if (gesture.current.dragged) {
                  event.preventDefault()
                  return
                }
                if (
                  matchMedia('(pointer:coarse)').matches &&
                  project.previewMotion &&
                  event.detail > 0 &&
                  touchPreview.current !== project.id &&
                  !presentation.current.reduced
                ) {
                  event.preventDefault()
                  touchPreview.current = project.id
                  previews.start(project, project.playOnSelection ? 'explicit' : 'hover')
                  return
                }
                openProject(event, true)
              }}
            />
            {project.playOnSelection && !presentation.current.reduced && (
              <button
                type="button"
                className="farm-preview-replay"
                onClick={() => previews.start(project, 'explicit')}
              >
                Replay preview
              </button>
            )}
          </div>
          <div className="menu-native-viewport">
            {menuViews
              .filter((view) => view.presentation !== 'media')
              .map((native) => {
                const current = native.id === project.id
                return (
                  <div
                    key={native.id}
                    className={`menu-projected-target menu-native-panel ${current ? 'menu-preview-target' : ''}`}
                    ref={(node) => {
                      if (node)
                        presentation.current.nativeTargets.set(native.id, node)
                      else presentation.current.nativeTargets.delete(native.id)
                    }}
                    data-glass-substrate
                    data-project-id={native.id}
                    data-current={current}
                    data-native-presentation={native.presentation}
                    data-smoke-target={current ? 'media' : undefined}
                    inert={!active || hidden || !current}
                    onPointerMove={(event) => {
                      if (current && event.pointerType === 'mouse') {
                        pointer.current = { x: event.clientX, y: event.clientY }
                        hover(event.clientX, event.clientY)
                      }
                    }}
                    onPointerLeave={() => {
                      pointer.current = { x: NaN, y: NaN }
                      presentation.current.hovered = false
                    }}
                  >
                    {native.presentation === 'gravity' ? (
                      <PortfolioGravity
                        maxGlyphs={glyphBudget}
                        deviceTilt={false}
                        active={current && mediaEligible}
                        reduced={presentation.current.reduced}
                      >
                        <div
                          className="portfolio-gravity-cue"
                          data-glass-substrate
                        >
                          <p>This is my Portfolio</p>
                          <p>click anywhere in this box</p>
                        </div>
                      </PortfolioGravity>
                    ) : (
                      <ProfileActivity
                        active={current && mediaEligible}
                        reduced={presentation.current.reduced}
                        onProfile={(event) => {
                          if (
                            event.button ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return
                          event.preventDefault()
                          onResource(native)
                        }}
                      />
                    )}
                  </div>
                )
              })}
          </div>
          <div className="menu-text-viewport">
            {menuViews.map((item) => {
              const current = item.id === menuViews[view].id
              const project = item
              const actionHref = project.action.href
              return (
                <div
                  className="menu-project"
                  data-glass-substrate
                  key={project.id}
                  data-project-id={project.id}
                  data-current={current}
                  aria-hidden={!current}
                  inert={!active || hidden || !current}
                  ref={(node) => {
                    if (node)
                      presentation.current.textTargets.set(project.id, node)
                    else presentation.current.textTargets.delete(project.id)
                  }}
                >
                  <h1
                    data-glass-substrate
                    className={
                      project.titleLines.length > 1 ? 'menu-title--two' : ''
                    }
                  >
                    {project.titleLines.map((line, index) => (
                      <span key={line}>
                        {index > 0 && <br />}
                        {line}
                      </span>
                    ))}
                  </h1>
                  <p data-glass-substrate className="menu-description">
                    {project.description}
                  </p>
                  <div className="menu-actions">
                    <a
                      ref={(element) => {
                        if (current) actionRef.current = element
                      }}
                      className="ui-action ui-primary"
                      data-smoke-target="resource"
                      data-project-id={project.id}
                      href={actionHref}
                      aria-disabled={aligning || undefined}
                      onPointerDown={(event) => {
                        gesture.current = {
                          x: event.clientX,
                          y: event.clientY,
                          dragged: false,
                          project,
                        }
                      }}
                      onClick={(event) => openProject(event, false, project)}
                    >
                      {project.action.label}
                    </a>
                    <button
                      type="button"
                      className="ui-action ui-circle"
                      data-smoke-target="help"
                      data-project-id={project.id}
                      aria-label={`About ${project.title}`}
                      aria-haspopup="dialog"
                      aria-expanded={helpOpen}
                      onClick={(event) =>
                        onProjectHelp(project, event.currentTarget)
                      }
                    >
                      <span aria-hidden="true">?</span>
                    </button>
                  </div>
                  {preview.projectId === project.id &&
                    preview.state === 'error' && (
                      <p className="preview-error" role="status">
                        Preview unavailable. Project link remains available.
                      </p>
                    )}
                </div>
              )
            })}
          </div>
        </div>
        {menuViews.map((item) => (
          <section
            className="menu-section"
            id={`project-${item.id}`}
            key={item.id}
            aria-label={item.title}
          />
        ))}
      </div>
      {createPortal(
        <dialog
          id="projects-index"
          ref={indexDialog}
          className="projects-index glass-window"
          data-glass-lens="window"
          aria-label="Projects index"
          onCancel={(event) => {
            event.preventDefault()
            pendingSelection.current = null
            selectionSequence.current++
            dismissIndex()
          }}
        >
          <div className="index-heading">
            <h2>Projects</h2>
            <PaneCloseButton
              label="Close projects index"
              onClose={() => {
                pendingSelection.current = null
                selectionSequence.current++
                dismissIndex()
              }}
            />
          </div>
          <div className="projects-index-rows">
            {menuViews.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-current={view === index ? 'true' : undefined}
                onClick={() => {
                  pendingSelection.current = {
                    id: item.id,
                    token: ++selectionSequence.current,
                    fromIntro: hidden,
                  }
                  dismissIndex()
                }}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                {item.title}
                <b aria-hidden="true">↗</b>
              </button>
            ))}
          </div>
        </dialog>,
        document.body,
      )}
      {notice && (
        <p className="hub-notice" role="status">
          {notice}
        </p>
      )}
    </main>
  )
}

// The same authoritative element is moved into the static surface: no second
// decoder, duplicated playback state or hidden auto-playing clone.
function StaticPreview({ video }: { video: HTMLVideoElement }) {
  const slot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const container = slot.current!
    video.classList.add('static-preview-video')
    container.appendChild(video)
    return () => {
      video.classList.remove('static-preview-video')
      if (video.parentElement === container) document.body.appendChild(video)
    }
  }, [video])
  return <div ref={slot} className="menu-static-preview" aria-hidden="true" />
}
