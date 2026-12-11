import type { FlightRect, Point2 } from '../../core/paneFlight'

const headerPanes = '#projects-index,#info-panel,#experience-settings'
export const isHeaderPane = (node: HTMLElement) => node.matches(headerPanes)

const interpolate = (from: number, to: number, amount: number) =>
  from + (to - from) * amount
const ease = (value: number) => {
  const t = Math.min(1, Math.max(0, value))
  return t * t * (3 - 2 * t)
}
const aperture = (anchor: Point2): FlightRect => ({
  x: anchor.x - 18,
  y: anchor.y - 2,
  width: 36,
  height: 13,
})

// A single screen-space film samples both the canvas and the projected DOM.
// The native dialog stays independent so focus and hit testing remain native.
export class HeaderPaneFilm {
  readonly element = document.createElement('div')
  private from: FlightRect
  private current: FlightRect
  private fromOpacity = 1
  private opacity = 1
  private copy: HTMLCanvasElement | null = null
  private copyFront = 0

  constructor(private readonly pane: HTMLElement, anchor: Point2) {
    this.from = this.current = aperture(anchor)
    this.element.dataset.paneFilm = pane.id
    this.element.setAttribute('aria-hidden', 'true')
    pane.dataset.headerFilm = 'true'
    pane.before(this.element)
  }

  retarget(opening: boolean, paint?: HTMLCanvasElement, front = 1) {
    this.from = this.current
    this.fromOpacity = this.opacity
    if (opening) return
    if (this.copy && this.copyFront > front) {
      this.reveal(0, 1, 0)
      return
    }
    this.element.replaceChildren()
    this.copy = null
    if (!paint || front <= 0) return
    this.copy = document.createElement('canvas')
    this.copy.width = paint.width
    this.copy.height = paint.height
    this.copy.getContext('2d')?.drawImage(paint, 0, 0)
    this.copyFront = front
    this.reveal(0, 1, 0)
    this.element.append(this.copy)
  }

  // A reversal keeps the closing snapshot until the native rows can replace it.
  reveal(visible: number, height: number, seam: number) {
    if (!this.copy) return
    const front = Math.min(1, visible / height)
    const solid = Math.max(0, (visible - seam) / height)
    if (solid >= this.copyFront) {
      this.copy.remove()
      this.copy = null
      return
    }
    this.copy.style.clipPath = `inset(${solid * 100}% 0 ${(1 - this.copyFront) * 100}% 0)`
    this.copy.style.maskImage = front
      ? `linear-gradient(to bottom, transparent ${solid * 100}%, black ${front * 100}%)`
      : 'none'
  }

  draw(opening: boolean, progress: number, rect: FlightRect, anchor: Point2, radius: number) {
    const to = opening ? rect : aperture(anchor)
    const travel = ease(opening ? progress / 0.73 : progress)
    this.current = {
      x: interpolate(this.from.x, to.x, travel),
      y: interpolate(this.from.y, to.y, travel),
      width: interpolate(this.from.width, to.width, travel),
      height: interpolate(this.from.height, to.height, travel),
    }
    this.opacity = opening
      ? interpolate(this.fromOpacity, 1, ease(progress / 0.38))
      : this.fromOpacity * (1 - ease((progress - 0.24) / 0.76))
    const { x, y, width, height } = this.current
    const level = Number(this.pane.style.zIndex) || 20
    const style = this.element.style
    style.zIndex = String(opening ? level : level - 1)
    style.left = `${x}px`
    style.top = `${y}px`
    style.width = `${width}px`
    style.height = `${height}px`
    style.borderRadius = `${Math.min(radius, width / 2, height / 2)}px`
    style.opacity = String(this.opacity)
  }

  get bounds() {
    return this.current
  }

  remove() {
    this.element.remove()
    delete this.pane.dataset.headerFilm
  }
}
