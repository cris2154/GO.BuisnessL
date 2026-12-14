import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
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
      return () => {
        cancelled = true
        destroy?.()
      }
    })

    const canvas = this.querySelector<HTMLCanvasElement>('[data-rings]')
    if (canvas) media.add(motion, () => deferRings(canvas))
    let mounting = true
    media.add(motion, context => {
      gsap.fromTo('[data-scroll-progress]', { scaleX: 0 }, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { id: 'scroll-progress', start: 0, end: 'max', scrub: true }
      })
      if (mounting && !location.hash && window.scrollY === 0) animateIntro()
      animateOpportunity()
      revealSection('[data-benefits]', '[data-reveal]')
      revealCards(context, '[data-benefit]', 28)
      revealSection('[data-form-section]', '[data-form-intro], [data-form-card]')
      revealSection('section[data-closing]', '[data-closing-item], [data-closing-heading], [data-closing-cta]')
      revealCards(context, '[data-footer]', 16)
      ScrollTrigger.sort()
    })
    mounting = false

    media.add(`(min-width: 64rem) and ${motion}`, () => {
      animateHeroScroll()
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

    // La validación cambia la altura del formulario sin redimensionar la ventana.
    const observer = new ResizeObserver(() => ScrollTrigger.refresh(true))
    const form = this.querySelector('[data-form-card]')
    if (form) observer.observe(form)
    document.fonts.ready.then(() => {
      if (this.isConnected) ScrollTrigger.refresh()
    })

    this.dispose = () => {
      observer.disconnect()
      media.revert()
    }
  }

  disconnectedCallback() {
    this.dispose?.()
    this.dispose = undefined
  }
}

function deferRings(canvas: HTMLCanvasElement) {
  let cancelled = false
  let dispose: (() => void) | undefined
  const load = () => {
    if (cancelled) return
    void import('./components/MagicRings.js').then(({ mountRings }) => {
      if (!cancelled) dispose = mountRings(canvas)
    }).catch(error => console.warn('Se mantiene el fondo estático', error))
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 1200 })
    else setTimeout(load, 100)
  })
  const dialog = document.querySelector<HTMLDialogElement>('#presentacion')
  const observe = () => observer.observe(canvas)
  const ready = () => {
    if (dialog?.open) dialog.addEventListener('close', observe, { once: true })
    else observe()
  }
  if (document.readyState === 'complete') ready()
  else window.addEventListener('load', ready, { once: true })
  return () => {
    cancelled = true
    window.removeEventListener('load', ready)
    dialog?.removeEventListener('close', observe)
    observer.disconnect()
    dispose?.()
  }
}

function animateIntro() {
  // Entrada rápida (<= 200ms) manteniendo el contenido visible en la primera pintura.
  gsap.timeline({ defaults: { duration: .16, ease: 'power3.out' } })
    .from('[data-intro]', { y: 10, stagger: .01, clearProps: 'transform' }, 0)
    .from('[data-hero-art]', { y: 10, clearProps: 'transform' }, 0)
    .from('[data-hero-orb], [data-hero-orbit]', {
      scale: .95, opacity: .75, stagger: .01, clearProps: 'opacity'
    }, 0)
}

function animateHeroScroll() {
  gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      id: 'hero-parallax',
      trigger: '[data-hero]',
      start: 'top top',
      end: 'bottom top',
      scrub: .55
    }
  })
    .to('[data-hero-orb]', { yPercent: -7 }, 0)
    .to('[data-hero-orbit]', { yPercent: -10, rotation: 12 }, 0)

  gsap.to('[data-scroll-hint]', {
    autoAlpha: 0, y: 10, ease: 'none',
    scrollTrigger: { start: 20, end: 160, scrub: true }
  })
}

function animateOpportunity() {
  gsap.timeline({
    defaults: { duration: .55, ease: 'power3.out', clearProps: 'transform' },
    scrollTrigger: { trigger: '[data-opportunity]', start: 'top 88%', once: true, fastScrollEnd: true }
  })
    .from('[data-opp-left] > *', { y: 22, stagger: .08 }, 0)
    .from('[data-opp-row]', { y: 16, stagger: .1 }, .1)
    .from('[data-opp-icon]', { scale: .8, rotation: -8, stagger: .1 }, .15)
}

function revealSection(trigger: string, items: string) {
  gsap.from(items, {
    y: 20, stagger: .08, duration: .55, ease: 'power3.out', clearProps: 'transform',
    scrollTrigger: { trigger, start: 'clamp(top 88%)', once: true, fastScrollEnd: true }
  })
}

function revealCards(context: gsap.Context, selector: string, distance: number) {
  ScrollTrigger.batch(selector, {
    start: 'clamp(top 92%)',
    once: true,
    interval: .06,
    onEnter: (cards) => {
      // batch ejecuta el callback después del montaje. Asociar sus tweens al mismo contexto.
      context.add(() => {
        gsap.from(cards, {
          y: distance, duration: .55, stagger: .08, ease: 'power3.out', clearProps: 'transform'
        })
        const icons = cards.flatMap(card => Array.from(card.querySelectorAll('[data-icon]')))
        if (icons.length) {
          gsap.from(icons, {
            scale: .8, rotation: -10, duration: .48, stagger: .08,
            ease: 'power3.out', clearProps: 'transform'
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
