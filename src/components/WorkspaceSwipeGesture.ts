/**
 * WorkspaceSwipeGesture - First principles trackpad swipe detection
 * 
 * Core principles:
 * 1. Trackpad swipes emit wheel events with deltaX for horizontal movement
 * 2. Accumulate delta with decay to distinguish gestures from scroll
 * 3. Provide visual feedback during swipe progress
 * 4. Trigger action when threshold is reached
 * 5. Prevent rapid re-triggering with cooldown
 */

export interface SwipeGestureConfig {
  threshold: number         // Accumulated delta to trigger switch (default: 150)
  decayRate: number         // How fast accumulated delta decays (default: 0.92)
  decayInterval: number     // Decay tick interval in ms (default: 16)
  cooldown: number          // Cooldown after switch in ms (default: 400)
  verticalLockRatio: number // Ignore if vertical scroll dominates (default: 2)
}

export interface SwipeGestureCallbacks {
  onSwipeLeft: () => boolean   // Returns true if switch happened
  onSwipeRight: () => boolean  // Returns true if switch happened
  canSwipeLeft: () => boolean  // Check if left swipe is possible
  canSwipeRight: () => boolean // Check if right swipe is possible
}

const DEFAULT_CONFIG: SwipeGestureConfig = {
  threshold: 150,
  decayRate: 0.92,
  decayInterval: 16,
  cooldown: 400,
  verticalLockRatio: 2,
}

export class WorkspaceSwipeGesture {
  private config: SwipeGestureConfig
  private callbacks: SwipeGestureCallbacks
  
  private accumulator = 0
  private decayTimer: ReturnType<typeof setInterval> | null = null
  private cooldownActive = false
  private enabled = true
  
  private indicatorLeft: HTMLElement | null = null
  private indicatorRight: HTMLElement | null = null

  /** Computed styles are expensive on every wheel tick; cache per element/class. */
  private scrollableCache = new WeakMap<Element, { key: string; blocked: boolean }>()
  private visualFrame: number | null = null
  private cooldownTimer: ReturnType<typeof setTimeout> | null = null
  private triggeredTimer: ReturnType<typeof setTimeout> | null = null
  
  constructor(callbacks: SwipeGestureCallbacks, config: Partial<SwipeGestureConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config }
    this.callbacks = callbacks
    this.createIndicators()
    this.bindEvents()
  }
  
  private createIndicators(): void {
    // Left edge indicator
    this.indicatorLeft = document.createElement('div')
    this.indicatorLeft.className = 'swipe-edge-indicator swipe-edge-left'
    this.indicatorLeft.innerHTML = '<div class="swipe-edge-glow"></div><i class="ri-arrow-left-s-line"></i>'
    document.body.appendChild(this.indicatorLeft)
    
    // Right edge indicator
    this.indicatorRight = document.createElement('div')
    this.indicatorRight.className = 'swipe-edge-indicator swipe-edge-right'
    this.indicatorRight.innerHTML = '<div class="swipe-edge-glow"></div><i class="ri-arrow-right-s-line"></i>'
    document.body.appendChild(this.indicatorRight)
  }
  
  private bindEvents(): void {
    document.addEventListener('wheel', this.handleWheel, { passive: false })
  }
  
  private handleWheel = (e: WheelEvent): void => {
    // Skip if disabled, in cooldown, or inside scrollable/interactive elements
    if (!this.enabled) return
    if (this.cooldownActive) return
    if (this.isInsideScrollable(e.target as HTMLElement)) return
    
    const { deltaX, deltaY } = e
    
    // Ignore if vertical movement dominates (user is scrolling, not swiping)
    if (Math.abs(deltaY) > Math.abs(deltaX) * this.config.verticalLockRatio) {
      return
    }
    
    // Only process meaningful horizontal movement
    if (Math.abs(deltaX) < 2) return
    
    // Prevent default browser back/forward navigation
    e.preventDefault()
    
    // Check if swipe direction is possible
    const canGoLeft = this.callbacks.canSwipeLeft()
    const canGoRight = this.callbacks.canSwipeRight()
    
    // Accumulate delta (negative = swipe right for next, positive = swipe left for prev)
    // Dampen accumulation if direction is not possible
    if (deltaX < 0 && !canGoRight) {
      this.accumulator += deltaX * 0.2 // Rubber-band effect
    } else if (deltaX > 0 && !canGoLeft) {
      this.accumulator += deltaX * 0.2 // Rubber-band effect
    } else {
      this.accumulator += deltaX
    }
    
    // Start decay timer on demand
    this.ensureDecay()
    
    // Update visual feedback (coalesced to one paint per frame)
    this.scheduleIndicators()
    
    // Check if threshold reached
    if (this.accumulator <= -this.config.threshold && canGoRight) {
      this.triggerSwipe('right')
    } else if (this.accumulator >= this.config.threshold && canGoLeft) {
      this.triggerSwipe('left')
    }
  }
  
  private isInsideScrollable(target: HTMLElement): boolean {
    let el: HTMLElement | null = target
    while (el && el !== document.body) {
      // Skip if inside modal, settings panel, or scrollable container
      if (el.classList.contains('modal-overlay') && el.classList.contains('visible')) return true
      if (el.classList.contains('settings-panel') && el.classList.contains('open')) return true
      if (el.classList.contains('sidebar')) return true

      // Cache computed style per element; the class string acts as an
      // invalidation key (modals/panels toggle visibility via classes).
      const key = `${el.className}|${el.scrollWidth > el.clientWidth}`
      const cached = this.scrollableCache.get(el)
      if (cached?.key === key) {
        if (cached.blocked) return true
      } else {
        const style = getComputedStyle(el)
        const blocked = (style.overflowX === 'auto' || style.overflowX === 'scroll')
          && el.scrollWidth > el.clientWidth
        this.scrollableCache.set(el, { key, blocked })
        if (blocked) return true
      }

      el = el.parentElement
    }
    return false
  }

  private scheduleIndicators(): void {
    if (this.visualFrame !== null) return
    this.visualFrame = requestAnimationFrame(() => {
      this.visualFrame = null
      this.updateIndicators()
    })
  }

  private updateIndicators(): void {
    const progress = Math.abs(this.accumulator) / this.config.threshold
    const opacity = Math.min(progress * 0.8, 0.8)
    const scale = 0.8 + Math.min(progress * 0.4, 0.4)
    
    if (this.accumulator < 0) {
      // Swiping right (next workspace)
      this.indicatorRight!.style.opacity = String(opacity)
      this.indicatorRight!.style.transform = `translateY(-50%) scale(${scale})`
      this.indicatorRight!.classList.toggle('ready', progress >= 1)
      this.indicatorLeft!.style.opacity = '0'
      this.indicatorLeft!.classList.remove('ready')
    } else if (this.accumulator > 0) {
      // Swiping left (previous workspace)
      this.indicatorLeft!.style.opacity = String(opacity)
      this.indicatorLeft!.style.transform = `translateY(-50%) scale(${scale})`
      this.indicatorLeft!.classList.toggle('ready', progress >= 1)
      this.indicatorRight!.style.opacity = '0'
      this.indicatorRight!.classList.remove('ready')
    } else {
      this.indicatorLeft!.style.opacity = '0'
      this.indicatorRight!.style.opacity = '0'
      this.indicatorLeft!.classList.remove('ready')
      this.indicatorRight!.classList.remove('ready')
    }
  }
  
  private triggerSwipe(direction: 'left' | 'right'): void {
    const success = direction === 'left' 
      ? this.callbacks.onSwipeLeft()
      : this.callbacks.onSwipeRight()
    
    if (success) {
      // Show success feedback
      const indicator = direction === 'left' ? this.indicatorLeft : this.indicatorRight
      indicator?.classList.add('triggered')
      this.triggeredTimer = setTimeout(() => {
        indicator?.classList.remove('triggered')
        this.triggeredTimer = null
      }, 300)

      // Enter cooldown
      this.cooldownActive = true
      this.cooldownTimer = setTimeout(() => {
        this.cooldownActive = false
        this.cooldownTimer = null
      }, this.config.cooldown)
    }
    
    // Reset accumulator
    this.accumulator = 0
    this.scheduleIndicators()
  }
  
  private ensureDecay(): void {
    if (this.decayTimer) return
    this.decayTimer = setInterval(() => {
      if (Math.abs(this.accumulator) > 0.5) {
        this.accumulator *= this.config.decayRate
        this.scheduleIndicators()
      } else {
        this.accumulator = 0
        this.scheduleIndicators()
        clearInterval(this.decayTimer!)
        this.decayTimer = null
      }
    }, this.config.decayInterval)
  }
  
  public destroy(): void {
    document.removeEventListener('wheel', this.handleWheel)
    if (this.decayTimer) {
      clearInterval(this.decayTimer)
      this.decayTimer = null
    }
    if (this.visualFrame !== null) {
      cancelAnimationFrame(this.visualFrame)
      this.visualFrame = null
    }
    if (this.cooldownTimer) { clearTimeout(this.cooldownTimer); this.cooldownTimer = null }
    if (this.triggeredTimer) { clearTimeout(this.triggeredTimer); this.triggeredTimer = null }
    this.indicatorLeft?.remove()
    this.indicatorRight?.remove()
  }
  
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) {
      this.accumulator = 0
      this.scheduleIndicators()
    }
  }
}
