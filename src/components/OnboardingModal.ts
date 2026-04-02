import { t } from '../i18n'

export interface OnboardingModalCallbacks {
  onComplete: () => void
  onAddFirstLink: () => void
}

export class OnboardingModal {
  private overlay: HTMLElement
  private step = 1
  private totalSteps = 3
  private cbs: OnboardingModalCallbacks

  constructor(cbs: OnboardingModalCallbacks) {
    this.cbs = cbs
    this.overlay = this.build()
    document.body.appendChild(this.overlay)
  }

  private build(): HTMLElement {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay onboarding-modal-overlay'
    overlay.innerHTML = `
      <div class="onboarding-modal">
        <div class="onboarding-content" id="onboardingContent"></div>
        <div class="onboarding-footer">
          <div class="onboarding-dots" id="onboardingDots"></div>
          <div class="onboarding-actions">
            <button type="button" class="btn-skip" id="onboardingSkip">${t('onboardingSkip')}</button>
            <button type="button" class="btn-primary" id="onboardingNext">${t('onboardingNext')}</button>
          </div>
        </div>
      </div>
    `

    overlay.querySelector('#onboardingSkip')!.addEventListener('click', () => this.complete())
    overlay.querySelector('#onboardingNext')!.addEventListener('click', () => this.nextStep())

    return overlay
  }

  show(): void {
    this.step = 1
    this.renderStep()
    this.overlay.classList.add('visible')
  }

  private renderStep(): void {
    const content = this.overlay.querySelector('#onboardingContent')!
    const dots = this.overlay.querySelector('#onboardingDots')!
    const nextBtn = this.overlay.querySelector('#onboardingNext') as HTMLButtonElement
    const skipBtn = this.overlay.querySelector('#onboardingSkip') as HTMLButtonElement

    // Render dots
    dots.innerHTML = Array.from({ length: this.totalSteps }, (_, i) => 
      `<span class="onboarding-dot ${i + 1 === this.step ? 'active' : ''}"></span>`
    ).join('')

    // Update button text
    if (this.step === this.totalSteps) {
      nextBtn.textContent = t('onboardingStart')
      skipBtn.style.display = 'none'
    } else {
      nextBtn.textContent = t('onboardingNext')
      skipBtn.style.display = ''
    }

    // Render content based on step
    switch (this.step) {
      case 1:
        content.innerHTML = `
          <div class="onboarding-icon"><i class="ri-compass-3-line"></i></div>
          <h2>${t('onboardingWelcome')}</h2>
          <p>${t('onboardingWelcomeDesc')}</p>
        `
        break
      case 2:
        content.innerHTML = `
          <div class="onboarding-icon"><i class="ri-keyboard-line"></i></div>
          <h2>${t('onboardingShortcuts')}</h2>
          <div class="onboarding-shortcuts">
            <div class="shortcut-row"><kbd>1</kbd>-<kbd>9</kbd> <span>${t('onboardingShortcut19')}</span></div>
            <div class="shortcut-row"><kbd>/</kbd> ${t('onboardingOr')} <kbd>⌘K</kbd> <span>${t('onboardingShortcutSearch')}</span></div>
            <div class="shortcut-row"><kbd>N</kbd> <span>${t('onboardingShortcutNew')}</span></div>
            <div class="shortcut-row"><kbd>S</kbd> <span>${t('onboardingShortcutSettings')}</span></div>
          </div>
        `
        break
      case 3:
        content.innerHTML = `
          <div class="onboarding-icon"><i class="ri-add-circle-line"></i></div>
          <h2>${t('onboardingAddFirst')}</h2>
          <p>${t('onboardingAddFirstDesc')}</p>
        `
        break
    }
  }

  private nextStep(): void {
    if (this.step < this.totalSteps) {
      this.step++
      this.renderStep()
    } else {
      this.complete()
      // Trigger add link modal
      this.cbs.onAddFirstLink()
    }
  }

  private complete(): void {
    this.overlay.classList.remove('visible')
    this.cbs.onComplete()
  }
}
