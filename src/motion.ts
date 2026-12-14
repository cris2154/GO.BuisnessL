import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
gsap.ticker.lagSmoothing(500, 33)
ScrollTrigger.config({ ignoreMobileResize: true })

// Este módulo solo se importa desde el script de cliente de la landing.
class LandingPage extends HTMLElement {
  private dispose?: () => void

  connectedCallback() {
    const media = gsap.matchMedia(this)
    const header = this.querySelector<HTMLElement>('[data-site-header]')!
    const links = header.querySelectorAll<HTMLAnchorElement>('[data-nav-link]')
    media.add('all', () => {
      // El fondo y la sección actual también se indican con movimiento reducido.
      ScrollTrigger.create({
        id: 'header-state',
        start: 24,
        end: () => ScrollTrigger.maxScroll(window) + 1,
        toggleClass: { targets: header, className: 'is-scrolled' }
      })

      const hero = this.querySelector<HTMLElement>('[data-hero]')
      if (hero) {
        ScrollTrigger.create({
          id: 'header-cta',
          trigger: hero,
          start: 'bottom 18%',
          end: () => ScrollTrigger.maxScroll(window) + 1,
          toggleClass: { targets: header, className: 'is-past-hero' }
        })
      }

      for (const link of links) {
        const section = this.querySelector<HTMLElement>(link.hash)
        if (!section) continue
        const updateLink = (self: ScrollTrigger) => {
          if (self.isActive) link.setAttribute('aria-current', 'location')
          else link.removeAttribute('aria-current')
        }
        ScrollTrigger.create({
          id: `nav-${section.id}`,
          trigger: section,
          start: 'top 35%',
          end: 'bottom 35%',
          onToggle: updateLink,
          onRefresh: updateLink
        })
      }

      return () => {
        header.classList.remove('is-scrolled', 'is-past-hero')
        links.forEach(link => link.removeAttribute('aria-current'))
      }
    })

    // Mantener las entradas independientes del ancho evita repetirlas al girar el dispositivo.
    const motion = '(prefers-reduced-motion: no-preference)'
    media.add(`(pointer: coarse) and ${motion}, (max-width: 767px) and ${motion}`, () => {
      let cancelled = false
      let destroy: (() => void) | undefined
      let idleId: number | undefined
      let timeoutId: number | undefined
      const mountLenis = () => {
        if (cancelled) return
        void import('lenis').then(({ default: Lenis }) => {
          if (cancelled) return
          const lenis = new Lenis({
            syncTouch: true,
            syncTouchLerp: 0.12,
            touchInertiaExponent: 1.5,
            smoothWheel: false,
            prevent: node => node.matches('dialog, nav.open, input, textarea, select')
          })
          const tick = (seconds: number) => lenis.raf(seconds * 1000)
          lenis.on('scroll', ScrollTrigger.update)
          gsap.ticker.add(tick)

          const dialog = this.querySelector('dialog')
          const syncDialog = () => dialog?.open ? lenis.stop() : lenis.start()
          const observer = new MutationObserver(syncDialog)
          if (dialog) observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
          syncDialog()
          destroy = () => {
            observer.disconnect()
            gsap.ticker.remove(tick)
            lenis.destroy()
          }
        }).catch(error => console.warn('Se mantiene el desplazamiento nativo', error))
      }
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(mountLenis, { timeout: 600 })
      } else {
        timeoutId = window.setTimeout(mountLenis, 60)
      }
      return () => {
        cancelled = true
        if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId)
        if (timeoutId !== undefined) window.clearTimeout(timeoutId)
        destroy?.()
      }
    })

    let mounting = true
    media.add(motion, context => {
      gsap.fromTo('[data-scroll-progress]', { scaleX: 0 }, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { id: 'scroll-progress', start: 0, end: 'max', scrub: true }
      })
      const hero = this.querySelector<HTMLElement>('[data-hero]')
      const showIntro = mounting && (!location.hash || location.hash === '#inicio') && window.scrollY === 0
      animateOpportunity()
      revealSection('[data-benefits]', '[data-reveal]')
      revealCards(context, '[data-benefit]', 28)
      revealSection('[data-form-section]', '[data-form-intro], [data-form-card]')
      revealSection('section[data-closing]', '[data-closing-item], [data-closing-heading], [data-closing-cta]')
      revealCards(context, '[data-footer]', 16)
      ScrollTrigger.sort()
      if (hero) return bindHeroIntro(hero, showIntro, context)
    })
    mounting = false

    media.add(`(min-width: 64rem) and ${motion}`, () => {
      animateScrollHint()
      gsap.fromTo('[data-opp-card]', { yPercent: 4 }, {
        yPercent: -4, ease: 'none',
        scrollTrigger: { trigger: '[data-opportunity]', start: 'top bottom', end: 'bottom top', scrub: .7 }
      })
      gsap.fromTo('[data-closing-rings]', { scale: .94, yPercent: 4 }, {
        scale: 1.06, yPercent: -4, ease: 'none',
        scrollTrigger: {
          id: 'closing-rings',
          trigger: 'section[data-closing]',
          start: 'clamp(top bottom)',
          end: 'clamp(bottom top)',
          scrub: .7
        }
      })
      // El paralaje se registra después de las entradas y puede cambiar al redimensionar.
      ScrollTrigger.sort()
    })

    media.add(`(hover: hover) and (pointer: fine) and ${motion}`, () => {
      const controller = new AbortController()
      this.querySelectorAll<HTMLElement>('[data-magnetic]').forEach(button => {
        animateButton(button, controller.signal)
      })
      return () => controller.abort()
    })

    // La validación cambia la altura del formulario sin redimensionar la ventana (con debounce móvil).
    let refreshTimer: number | undefined
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        if (this.isConnected) ScrollTrigger.refresh(true)
      }, 120)
    }
    const observer = new ResizeObserver(scheduleRefresh)
    const form = this.querySelector('[data-form-card]')
    if (form) observer.observe(form)
    document.fonts.ready.then(() => {
      if (this.isConnected) ScrollTrigger.refresh()
    })

    this.dispose = () => {
      window.clearTimeout(refreshTimer)
      observer.disconnect()
      media.revert()
    }
  }

  disconnectedCallback() {
    this.dispose?.()
    this.dispose = undefined
  }
}

function bindHeroIntro(hero: HTMLElement, showIntro: boolean, context: gsap.Context) {
  const dialog = hero.querySelector<HTMLDialogElement>('#presentacion')
  let intro: gsap.core.Timeline | undefined
  // Los tweens from() aplican su estado inicial incluso en una línea de tiempo pausada.
  // Crear la secuencia solo después de que el diálogo haya salido de la pantalla.
  const play = () => {
    if (dialog?.open) return
    if (!intro) context.add(() => { intro = createHeroIntro(hero) })
    intro?.restart()
  }
  const observer = new MutationObserver(() => {
    if (dialog?.open && intro?.isActive()) intro.progress(1)
  })
  if (dialog) {
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
    dialog.addEventListener('close', play)
  }
  if (showIntro && !dialog?.open) play()
  return () => {
    observer.disconnect()
    dialog?.removeEventListener('close', play)
  }
}

function createHeroIntro(hero: HTMLElement) {
  const select = gsap.utils.selector(hero)
  const intro = gsap.timeline({
    paused: true,
    defaults: { duration: .5, ease: 'power3.out', clearProps: 'transform,transformOrigin,opacity,visibility' }
  })
  const descend = { y: -16, scale: .94, autoAlpha: 0, transformOrigin: '50% 0%' }
  return intro
    .from(select('h1 > span'), { ...descend, y: -24, scale: .88, stagger: .11, duration: .62 }, 0)
    .from(select('h1 + p'), { ...descend }, .22)
    .from(select('[data-hero-art]'), {
      ...descend, y: -26, scale: .86, duration: .72, ease: 'power2.out'
    }, .32)
    // El botón magnético gestiona su propia transformación.
    .from(select('#ver-video'), { ...descend }, .46)
    .from(select('.actions > .cta'), { opacity: 0, clearProps: 'opacity' }, .52)
    .from(select('.actions > .cta > span:last-of-type'), { ...descend, y: -8 }, .52)
    .from(select('.actions + p'), { ...descend, y: -10 }, .62)
    .from(select('ul > li'), { ...descend, stagger: .06 }, .7)

}

function animateScrollHint() {
  gsap.to('[data-scroll-hint]', {
    autoAlpha: 0, y: 10, ease: 'none',
    scrollTrigger: { start: 20, end: 160, scrub: true }
  })
}

function animateOpportunity() {
  gsap.timeline({
    defaults: { duration: .42, ease: 'power3.out', clearProps: 'transform,opacity' },
    scrollTrigger: { trigger: '[data-opportunity]', start: 'top 88%', once: true, fastScrollEnd: true }
  })
    .from('[data-opp-left] > *', { y: 18, opacity: 0, stagger: .055 }, 0)
    .from('[data-opp-row]', { y: 16, opacity: 0, stagger: .07 }, .06)
    .from('[data-opp-icon]', { scale: .84, rotation: -8, ease: 'back.out(1.4)', stagger: .07 }, .1)
}

function revealSection(trigger: string, items: string) {
  gsap.from(items, {
    y: 18, opacity: 0, stagger: .055, duration: .42, ease: 'power3.out', clearProps: 'transform,opacity',
    scrollTrigger: { trigger, start: 'clamp(top 88%)', once: true, fastScrollEnd: true }
  })
}

function revealCards(context: gsap.Context, selector: string, distance: number) {
  ScrollTrigger.batch(selector, {
    start: 'clamp(top 92%)',
    once: true,
    interval: .05,
    onEnter: (cards) => {
      // batch ejecuta el callback después del montaje. Asociar sus tweens al mismo contexto.
      context.add(() => {
        gsap.from(cards, {
          y: distance, opacity: 0, duration: .42, stagger: .055, ease: 'power3.out', clearProps: 'transform,opacity'
        })
        const icons = cards.flatMap(card => Array.from(card.querySelectorAll('[data-icon]')))
        if (icons.length) {
          gsap.from(icons, {
            scale: .84, rotation: -8, duration: .38, stagger: .055,
            ease: 'back.out(1.4)', clearProps: 'transform'
          })
        }
      })
    }
  })
}

function animateButton(button: HTMLElement, signal: AbortSignal) {
  // Reutilizar los tweens registrados en matchMedia, sin crear otros al mover el puntero.
  const clamp = gsap.utils.clamp(-6, 6)
  const xTo = gsap.quickTo(button, 'x', { duration: .3, ease: 'power3.out' })
  const yTo = gsap.quickTo(button, 'y', { duration: .3, ease: 'power3.out' })
  const shine = button.querySelector('[data-btn-shine]')
  const sweep = shine && gsap.fromTo(shine, { x: 0, xPercent: -160 }, {
    xPercent: 260, duration: .62, ease: 'power2.out', paused: true
  })

  button.addEventListener('mouseenter', () => {
    if (!button.matches(':disabled')) sweep?.restart()
  }, { signal })
  button.addEventListener('mousemove', event => {
    if (button.matches(':disabled')) return
    const rect = button.getBoundingClientRect()
    xTo(clamp((event.clientX - rect.left - rect.width / 2) * .18))
    yTo(clamp((event.clientY - rect.top - rect.height / 2) * .22) - 2)
  }, { signal })
  button.addEventListener('mouseleave', () => {
    xTo(0)
    yTo(0)
  }, { signal })
}

customElements.define('landing-page', LandingPage)
