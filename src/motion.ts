import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
gsap.ticker.lagSmoothing(500, 33)
ScrollTrigger.config({ ignoreMobileResize: true })

interface ScrollToDetail {
  top: number
  behavior: 'smooth' | 'instant'
}

interface LenisController {
  scroll: number
  isScrolling: boolean | 'native' | 'smooth'
  resize: () => void
  scrollTo: (
    target: number,
    options?: {
      immediate?: boolean
      duration?: number
      easing?: (t: number) => number
      lock?: boolean
    }
  ) => void
}

const SMOOTH_EASE_OUT = (t: number) => Math.min(1, 1.001 - 2 ** (-10 * t))

// Este módulo solo se importa desde el script de cliente de la landing.
class LandingPage extends HTMLElement {
  private dispose?: () => void
  private lenisInstance?: LenisController

  connectedCallback() {
    const media = gsap.matchMedia(this)
    const header = this.querySelector<HTMLElement>('[data-site-header]')!
    const links = header.querySelectorAll<HTMLAnchorElement>('[data-nav-link]')

    const onProgrammaticScroll = (event: Event) => {
      const custom = event as CustomEvent<ScrollToDetail>
      if (!this.lenisInstance || !custom.detail) return
      event.preventDefault()
      const { top, behavior } = custom.detail
      const distance = Math.abs(top - this.lenisInstance.scroll)
      const duration = Math.min(1.0, Math.max(0.55, distance / 1600))
      this.lenisInstance.scrollTo(top, {
        immediate: behavior === 'instant',
        duration,
        easing: SMOOTH_EASE_OUT,
        lock: false
      })
    }
    window.addEventListener('landing:scroll-to', onProgrammaticScroll)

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
          lerp: 0.095,
          smoothWheel: true,
          wheelMultiplier: 1,
          syncTouch: true,
          syncTouchLerp: 0.08,
          touchMultiplier: 1.35,
          touchInertiaExponent: 1.72,
          allowNestedScroll: true,
          stopInertiaOnNavigate: true,
          prevent: node => node.matches('dialog, nav.open, textarea, select, [popover]')
        })
        this.lenisInstance = lenis
        const tick = (seconds: number) => lenis.raf(seconds * 1000)
        lenis.on('scroll', ScrollTrigger.update)
        gsap.ticker.lagSmoothing(0)
        gsap.ticker.add(tick)

        const syncDialog = () => (this.querySelector('dialog[open]') ? lenis.stop() : lenis.start())
        const dialogObserver = new MutationObserver(syncDialog)
        this.querySelectorAll('dialog').forEach(dialog => {
          dialogObserver.observe(dialog, { attributes: true, attributeFilter: ['open'] })
        })
        syncDialog()

        let viewportTimer: number | undefined
        const onViewportResize = () => {
          window.clearTimeout(viewportTimer)
          viewportTimer = window.setTimeout(() => {
            if (!lenis.isScrolling) lenis.resize()
          }, 160)
        }
        window.visualViewport?.addEventListener('resize', onViewportResize, { passive: true })

        destroy = () => {
          if (this.lenisInstance === lenis) this.lenisInstance = undefined
          window.clearTimeout(viewportTimer)
          window.visualViewport?.removeEventListener('resize', onViewportResize)
          dialogObserver.disconnect()
          gsap.ticker.remove(tick)
          gsap.ticker.lagSmoothing(500, 33)
          lenis.destroy()
        }
      }).catch(error => console.warn('Se mantiene el desplazamiento nativo', error))

      return () => {
        cancelled = true
        destroy?.()
      }
    })

    media.add(motion, context => {
      gsap.fromTo('[data-scroll-progress]', { scaleX: 0 }, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: { id: 'scroll-progress', start: 0, end: 'max', scrub: true }
      })

      // Despliegue fluido de la cápsula del nav al desplazarse (móvil, tablet y escritorio).
      const navBackdrop = header.querySelector<HTMLElement>('[data-nav-backdrop]')
      const navShell = header.querySelector<HTMLElement>('[data-nav-shell]')
      if (navBackdrop && navShell) {
        const navScrollTl = gsap.timeline({
          paused: true,
          defaults: { duration: 0.34, ease: 'power3.out' }
        })
        navScrollTl
          .fromTo(
            navBackdrop,
            { opacity: 0, y: -10, scaleX: 0.96, scaleY: 0.9, transformOrigin: '50% 0%' },
            { opacity: 1, y: 0, scaleX: 1, scaleY: 1 },
            0
          )
          .fromTo(
            navShell,
            { y: 0 },
            { y: () => (window.matchMedia('(min-width: 48rem)').matches ? 4 : 0) },
            0
          )

        ScrollTrigger.create({
          id: 'nav-deploy-scroll',
          start: 24,
          end: () => ScrollTrigger.maxScroll(window) + 1,
          onEnter: () => navScrollTl.timeScale(1).play(),
          onLeaveBack: () => navScrollTl.timeScale(1.3).reverse(),
          onRefresh: self => {
            if (self.isActive) navScrollTl.progress(1)
            else navScrollTl.progress(0)
          }
        })
      }

      const hero = this.querySelector<HTMLElement>('[data-hero]')
      revealLandingText(this)
      ScrollTrigger.sort()
      if (hero) return bindHeroIntro(hero, header, context)
    })

    media.add(`(min-width: 64rem) and ${motion}`, () => {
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
        if (!this.isConnected) return
        if (this.lenisInstance && !this.lenisInstance.isScrolling) {
          this.lenisInstance.resize()
        }
        ScrollTrigger.refresh(true)
      }, 120)
    }
    const observer = new ResizeObserver(scheduleRefresh)
    const form = this.querySelector('[data-form-card]')
    if (form) observer.observe(form)
    document.fonts.ready.then(() => {
      if (!this.isConnected) return
      if (this.lenisInstance && !this.lenisInstance.isScrolling) {
        this.lenisInstance.resize()
      }
      ScrollTrigger.refresh()
    })

    this.dispose = () => {
      window.removeEventListener('landing:scroll-to', onProgrammaticScroll)
      window.clearTimeout(refreshTimer)
      observer.disconnect()
      media.revert()
      this.lenisInstance = undefined
    }
  }

  disconnectedCallback() {
    this.dispose?.()
    this.dispose = undefined
  }
}

function createHeaderIntro(header: HTMLElement) {
  const brand = header.querySelector<HTMLElement>('[data-brand-link]')
  const desktopLinks = window.matchMedia('(min-width: 48rem)').matches
    ? Array.from(header.querySelectorAll<HTMLElement>('#secciones > [data-nav-link]'))
    : []
  const cta = header.querySelector<HTMLElement>('[data-nav-cta]')
  const menuBtn = window.matchMedia('(max-width: 47.999rem)').matches
    ? header.querySelector<HTMLElement>('#menu')
    : null
  const trailing = [cta, menuBtn].filter((el): el is HTMLElement => Boolean(el))

  const tl = gsap.timeline({
    paused: true,
    defaults: { duration: 0.46, ease: 'power3.out', clearProps: 'transform,opacity,visibility' }
  })

  if (brand) {
    tl.from(brand, { y: -14, autoAlpha: 0 }, 0)
  }
  if (desktopLinks.length > 0) {
    tl.from(desktopLinks, { y: -12, autoAlpha: 0, stagger: 0.07, duration: 0.4 }, 0.08)
  }
  if (trailing.length > 0) {
    tl.from(trailing, { y: -12, scale: 0.94, autoAlpha: 0, stagger: 0.06, duration: 0.4 }, desktopLinks.length ? 0.18 : 0.1)
  }

  return tl
}

function bindHeroIntro(hero: HTMLElement, header: HTMLElement, context: gsap.Context) {
  const dialog = hero.querySelector<HTMLDialogElement>('#presentacion')
  let intro: gsap.core.Timeline | undefined
  let navIntro: gsap.core.Timeline | undefined
  let navIntroPlayed = false

  // Los tweens from() aplican su estado inicial incluso en una línea de tiempo pausada.
  // Crear la secuencia solo después de que el diálogo haya salido de la pantalla.
  const play = () => {
    const root = document.documentElement
    if (dialog?.open) return
    if (root.hasAttribute('data-hero-pending')) {
      if (!intro) {
        context.add(() => {
          navIntro = createHeaderIntro(header)
          intro = createHeroIntro(hero)
        })
      }
      navIntro?.restart()
      intro?.restart()
      navIntroPlayed = true
      // Mostrar el contenedor con el primer fotograma de GSAP ya aplicado.
      root.removeAttribute('data-hero-pending')
    } else if (!navIntroPlayed) {
      // Si se cargó directo a un ancla o sin modal inicial, desplegar igualmente el nav con GSAP.
      context.add(() => {
        navIntro = createHeaderIntro(header)
      })
      navIntro?.restart()
      navIntroPlayed = true
    }
  }
  const observer = new MutationObserver(() => {
    if (dialog?.open) {
      if (intro?.isActive()) intro.progress(1)
      if (navIntro?.isActive()) navIntro.progress(1)
    }
  })
  if (dialog) {
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] })
    dialog.addEventListener('close', play)
  }
  play()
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
    .from(select('[data-hero-badge]'), { ...descend, y: -12, duration: .46 }, 0)
    .from(select('h1 > span'), { ...descend, y: -24, scale: .88, stagger: .11, duration: .62 }, .06)
    .from(select('h1 + p'), { ...descend }, .26)
    .from(select('[data-hero-art]'), {
      ...descend, y: -26, scale: .86, duration: .72, ease: 'power2.out'
    }, .32)
    // El botón magnético gestiona su propia transformación.
    .from(select('#ver-video'), { ...descend }, .46)
    .from(select('.actions > .cta'), { opacity: 0, clearProps: 'opacity' }, .52)
    .from(select('.actions > .cta > span:last-of-type'), { ...descend, y: -8 }, .52)
    .from(select('[data-hero-whatsapp]'), { ...descend, y: -12 }, .56)
    .from(select('.actions + p'), { ...descend, y: -10 }, .62)
    .from(select('ul'), { opacity: 0, clearProps: 'opacity' }, .65)
    .from(select('ul > li'), { ...descend, stagger: .06 }, .7)
}


function revealLandingText(root: HTMLElement) {
  // Cada bloque tiene su propia entrada, incluso cuando las columnas se apilan en móvil.
  const groups = root.querySelectorAll<HTMLElement>(
    '[data-opp-left], [data-opp-row], [data-reveal], [data-benefit], [data-form-intro], [data-form-card], section[data-closing] > .wrap, [data-footer]'
  )
  for (const group of groups) {
    const card = group.matches('[data-opp-row], [data-benefit]')
    const form = group.matches('[data-form-card]')
    const selector = card ? 'h3, p'
      : form ? 'legend, legend + p'
      : group.matches('nav') ? 'h2, li'
      : ':scope > *'
    const items = group.querySelectorAll<HTMLElement>(selector)
    const timeline = gsap.timeline({
      defaults: { ease: 'power3.out', clearProps: 'transform,opacity' },
      scrollTrigger: {
        trigger: group,
        start: 'clamp(top 92%)',
        once: true,
        fastScrollEnd: true
      }
    })
    const icon = group.querySelector('[data-icon], [data-opp-icon]')
    if (icon) {
      timeline.from(icon, { scale: .84, rotation: -8, duration: .42, ease: 'back.out(1.4)' }, 0)
    }
    items.forEach((item, index) => {
      const title = item.matches('h2, h3, legend')
      timeline.from(item, {
        y: title ? 30 : 16,
        opacity: 0,
        duration: title ? .72 : .55
      }, index * .1)
    })
  }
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
