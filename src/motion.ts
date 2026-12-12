import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
gsap.defaults({ duration: 0.6, ease: 'power3.out' })
ScrollTrigger.config({ ignoreMobileResize: true })

const mm = gsap.matchMedia()

mm.add(
  {
    isDesktop: '(min-width: 1024px)',
    isMobile: '(max-width: 1023px)',
    reduceMotion: '(prefers-reduced-motion: reduce)',
    canHover: '(hover: hover) and (pointer: fine)'
  },
  (context) => {
    const { isDesktop, reduceMotion, canHover } = context.conditions!
    const cleanups: Array<() => void> = []

    const header = document.querySelector<HTMLElement>('[data-site-header]')
    const navShell = document.querySelector<HTMLElement>('[data-nav-shell]')
    const navBackdrop = document.querySelector<HTMLElement>('[data-nav-backdrop]')
    const navDivider = document.querySelector<HTMLElement>('[data-nav-divider]')
    const navLinks = gsap.utils.toArray<HTMLAnchorElement>('[data-nav-link]')

    // 1. Header scrolled flag (also drives reduced-motion static state)
    if (header) {
      ScrollTrigger.create({
        id: 'header-state',
        start: 40,
        end: 'max',
        onToggle: (self) => header.classList.toggle('is-scrolled', self.isActive)
      })
    }

    // 1b. ScrollSpy active section indicator (WCAG 1.4.1: aria-current + visible underline)
    const hoveredNavLinks = new WeakSet<HTMLAnchorElement>()
    navLinks.forEach((link) => {
      const targetId = link.getAttribute('href')
      if (!targetId?.startsWith('#')) return
      const section = document.querySelector<HTMLElement>(targetId)
      const underline = link.querySelector<HTMLElement>('[data-nav-underline]')
      if (!section) return

      ScrollTrigger.create({
        id: `nav-spy-${targetId.slice(1)}`,
        trigger: section,
        start: 'top 52%',
        end: 'bottom 48%',
        onToggle: (self) => {
          if (self.isActive) {
            link.setAttribute('aria-current', 'location')
            if (underline && !reduceMotion) {
              gsap.to(underline, {
                scaleX: 1,
                transformOrigin: 'left center',
                duration: 0.34,
                ease: 'power3.out',
                overwrite: 'auto'
              })
            }
          } else {
            link.removeAttribute('aria-current')
            if (underline && !reduceMotion && !hoveredNavLinks.has(link)) {
              gsap.to(underline, {
                scaleX: 0,
                transformOrigin: 'right center',
                duration: 0.28,
                ease: 'power2.inOut',
                overwrite: 'auto'
              })
            }
          }
        }
      })
    })

    // Respect prefers-reduced-motion: skip all spatial/scrub/hover motion
    if (reduceMotion) {
      return () => cleanups.forEach((fn) => fn())
    }

    // 2. Navbar transparent -> floating glass container morph via ScrollTrigger
    if (navShell && navBackdrop) {
      const navMorphTl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          id: 'nav-morph',
          start: 0,
          end: 130,
          scrub: 0.35
        }
      })

      navMorphTl
        .fromTo(
          navShell,
          { y: 0, scale: 1 },
          { y: isDesktop ? 14 : 10, scale: isDesktop ? 0.965 : 0.975 },
          0
        )
        .fromTo(
          navBackdrop,
          { autoAlpha: 0, scaleX: 1.04, scaleY: 0.86 },
          { autoAlpha: 1, scaleX: 1, scaleY: 1 },
          0
        )

      if (navDivider) {
        navMorphTl.fromTo(navDivider, { opacity: 1 }, { opacity: 0 }, 0)
      }
    }

    // 2b. Subtle entrance for navbar items on fresh load
    const navItems = gsap.utils.toArray<HTMLElement>('[data-nav-item]')
    if (navItems.length && !window.location.hash) {
      gsap.from(navItems, {
        y: -10,
        duration: 0.52,
        stagger: 0.06,
        ease: 'power3.out',
        clearProps: 'transform'
      })
    }

    // 2c. Reading progress bar inside the floating nav container
    const progressBar = document.querySelector<HTMLElement>('[data-scroll-progress]')
    if (progressBar) {
      gsap.to(progressBar, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          id: 'scroll-progress',
          start: 0,
          end: 'max',
          scrub: true
        }
      })
    }

    // 3. Hero (100dvh) entrance timeline + orthogonal desktop parallax
    const hero = document.querySelector<HTMLElement>('[data-hero]')
    if (hero) {
      const introItems = hero.querySelectorAll<HTMLElement>('[data-intro]')
      const orbs = hero.querySelectorAll<HTMLElement>('[data-hero-orb], [data-hero-orbit]')
      const dots = hero.querySelector<HTMLElement>('[data-hero-dots]')
      const art = hero.querySelector<HTMLElement>('[data-hero-art]')
      const symbols = hero.querySelectorAll<HTMLElement>('[data-hero-symbol]')
      const scrollHint = hero.querySelector<HTMLElement>('[data-scroll-hint]')
      const scrollHintArrow = hero.querySelector<HTMLElement>('[data-scroll-hint-arrow]')

      if (!window.location.hash) {
        const heroTl = gsap.timeline({
          defaults: { duration: isDesktop ? 0.65 : 0.52, ease: 'power3.out' }
        })

        heroTl
          .addLabel('intro', 0)
          .from(
            introItems,
            {
              y: isDesktop ? 18 : 12,
              stagger: 0.07,
              clearProps: 'transform'
            },
            'intro'
          )
          .addLabel('art', 0)
          .from(
            orbs,
            {
              scale: 0.9,
              opacity: 0.6,
              stagger: 0.06,
              clearProps: 'opacity'
            },
            'art'
          )

        if (dots) {
          heroTl.from(
            dots,
            {
              scale: 0.9,
              opacity: 0.4,
              duration: 0.52,
              clearProps: 'opacity'
            },
            'art+=0.04'
          )
        }

        if (art) {
          heroTl.from(
            art,
            {
              y: isDesktop ? 14 : 10,
              clearProps: 'transform'
            },
            'art'
          )
        }

        if (symbols.length) {
          heroTl
            .addLabel('badges', 'art+=0.18')
            .from(
              symbols,
              {
                y: 12,
                scale: 0.76,
                autoAlpha: 0,
                stagger: 0.08,
                duration: 0.5,
                ease: 'back.out(1.6)',
                clearProps: 'opacity,visibility'
              },
              'badges'
            )
        }
      }

      // Desktop scrubbed parallax (orthogonal transform axes so heroTl never conflicts)
      if (isDesktop) {
        const parallaxTl = gsap.timeline({
          defaults: { ease: 'none' },
          scrollTrigger: {
            id: 'hero-parallax',
            trigger: hero,
            start: 'top top',
            end: 'bottom top',
            scrub: 0.6
          }
        })

        const orb = hero.querySelector('[data-hero-orb]')
        const orbit = hero.querySelector('[data-hero-orbit]')
        if (orb) parallaxTl.fromTo(orb, { yPercent: 0 }, { yPercent: -7, immediateRender: false }, 0)
        if (orbit) parallaxTl.fromTo(orbit, { yPercent: 0, rotation: 0 }, { yPercent: -10, rotation: 12, immediateRender: false }, 0)
        if (dots) parallaxTl.fromTo(dots, { yPercent: 0, xPercent: 0 }, { yPercent: -15, xPercent: 9, immediateRender: false }, 0)
        if (symbols.length) {
          parallaxTl.fromTo(
            symbols,
            { yPercent: 0 },
            { yPercent: (i: number) => (i % 2 === 0 ? -45 : 30), immediateRender: false },
            0
          )
        }

        if (scrollHint) {
          gsap.fromTo(
            scrollHint,
            { autoAlpha: 1, y: 0 },
            {
              autoAlpha: 0,
              y: 10,
              ease: 'none',
              scrollTrigger: {
                id: 'hero-scroll-hint-fade',
                start: 20,
                end: 160,
                scrub: true
              }
            }
          )
        }

        if (scrollHintArrow) {
          const arrowBounce = gsap.to(scrollHintArrow, {
            y: 3.5,
            duration: 0.9,
            repeat: -1,
            yoyo: true,
            ease: 'sine.inOut'
          })
          ScrollTrigger.create({
            id: 'hero-hint-visibility',
            trigger: hero,
            start: 'top bottom',
            end: 'bottom top',
            onEnter: () => arrowBounce.play(),
            onEnterBack: () => arrowBounce.play(),
            onLeave: () => arrowBounce.pause(),
            onLeaveBack: () => arrowBounce.pause()
          })
        }
      }

      // Ambient gentle float on mobile badges, paused automatically offscreen
      if (symbols.length && !isDesktop) {
        const floatTween = gsap.to(symbols, {
          y: (i: number) => (i % 2 === 0 ? -6 : 6),
          duration: 2.6,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
          stagger: 0.35
        })
        ScrollTrigger.create({
          id: 'hero-float-visibility',
          trigger: hero,
          start: 'top bottom',
          end: 'bottom top',
          onEnter: () => floatTween.play(),
          onEnterBack: () => floatTween.play(),
          onLeave: () => floatTween.pause(),
          onLeaveBack: () => floatTween.pause()
        })
      }
    }

    // 4. Opportunity (100dvh) reveal timeline + subtle desktop parallax depth
    const opportunity = document.querySelector<HTMLElement>('[data-opportunity]')
    if (opportunity) {
      const leftChildren = opportunity.querySelectorAll<HTMLElement>('[data-opp-left] > *')
      const card = opportunity.querySelector<HTMLElement>('[data-opp-card]')
      const rows = opportunity.querySelectorAll<HTMLElement>('[data-opp-row]')
      const icons = opportunity.querySelectorAll<HTMLElement>('[data-opp-icon]')

      const oppTl = gsap.timeline({
        defaults: { duration: 0.58, ease: 'power3.out' },
        scrollTrigger: {
          id: 'opportunity-reveal',
          trigger: opportunity,
          start: 'top 88%',
          fastScrollEnd: true,
          once: true
        }
      })

      oppTl.addLabel('start', 0)
      if (leftChildren.length) {
        oppTl.from(leftChildren, { y: 24, stagger: 0.08, clearProps: 'transform' }, 'start')
      }
      if (card) {
        oppTl.from(card, { y: 28, clearProps: 'transform' }, 'start+=0.08')
      }
      if (rows.length) {
        oppTl.from(
          rows,
          { x: isDesktop ? 16 : 0, y: 12, stagger: 0.1, duration: 0.5, clearProps: 'transform' },
          'start+=0.14'
        )
      }
      if (icons.length) {
        oppTl.from(
          icons,
          { scale: 0.72, rotation: -10, stagger: 0.1, duration: 0.48, ease: 'back.out(1.7)', clearProps: 'transform' },
          'start+=0.18'
        )
      }

      if (card && isDesktop) {
        gsap.fromTo(
          card,
          { yPercent: 4 },
          {
            yPercent: -4,
            ease: 'none',
            immediateRender: false,
            scrollTrigger: {
              id: 'opportunity-card-parallax',
              trigger: opportunity,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.7
            }
          }
        )
      }
    }

    // 5. Benefits (100dvh) heading + ScrollTrigger.batch() responsive cascade
    const revealHeadings = gsap.utils.toArray<HTMLElement>('[data-reveal]')
    if (revealHeadings.length) {
      ScrollTrigger.batch(revealHeadings, {
        interval: 0.1,
        start: 'top 90%',
        once: true,
        onEnter: (elements) => {
          gsap.fromTo(
            elements,
            { y: 22 },
            {
              y: 0,
              duration: 0.56,
              stagger: 0.08,
              ease: 'power2.out',
              overwrite: true,
              clearProps: 'transform'
            }
          )
        }
      })
    }

    const benefitCards = gsap.utils.toArray<HTMLElement>('[data-benefit]')
    if (benefitCards.length) {
      ScrollTrigger.batch(benefitCards, {
        interval: 0.1,
        batchMax: () => (window.innerWidth >= 1280 ? 4 : window.innerWidth >= 640 ? 2 : 1),
        start: 'top 90%',
        once: true,
        onEnter: (cards) => {
          const icons = cards
            .map((card) => card.querySelector<HTMLElement>('[data-icon]'))
            .filter((el): el is HTMLElement => Boolean(el))

          const batchTl = gsap.timeline({ defaults: { ease: 'power3.out' } })
          batchTl.fromTo(
            cards,
            { y: 34 },
            {
              y: 0,
              duration: 0.6,
              stagger: 0.09,
              overwrite: true,
              clearProps: 'transform'
            }
          )
          if (icons.length) {
            batchTl.from(
              icons,
              {
                scale: 0.7,
                rotation: -12,
                duration: 0.52,
                stagger: 0.09,
                ease: 'back.out(1.8)',
                clearProps: 'transform'
              },
              0.08
            )
          }
        }
      })
    }

    // 6. Application form (100dvh) entrance
    const formSection = document.querySelector<HTMLElement>('[data-form-section]')
    if (formSection) {
      const formIntro = formSection.querySelector('[data-form-intro]')
      const formCard = formSection.querySelector('[data-form-card]')

      const formTl = gsap.timeline({
        defaults: { duration: 0.58, ease: 'power3.out' },
        scrollTrigger: {
          id: 'form-reveal',
          trigger: formSection,
          start: 'top 88%',
          fastScrollEnd: true,
          once: true
        }
      })

      if (formIntro) {
        formTl.from(formIntro, { y: 22, clearProps: 'transform' }, 0)
      }
      if (formCard) {
        formTl.from(formCard, { y: 28, clearProps: 'transform' }, 0.08)
      }
    }

    // 7. Final CTA (100dvh) monumental reveal + scrubbed radial rings
    const closing = document.querySelector<HTMLElement>('[data-closing]')
    if (closing) {
      const items = closing.querySelectorAll('[data-closing-item]')
      const heading = closing.querySelector('[data-closing-heading]')
      const cta = closing.querySelector('[data-closing-cta]')
      const rings = closing.querySelector('[data-closing-rings]')

      const closingTl = gsap.timeline({
        defaults: { duration: 0.6, ease: 'power3.out' },
        scrollTrigger: {
          id: 'closing-reveal',
          trigger: closing,
          start: 'top 86%',
          fastScrollEnd: true,
          once: true
        }
      })

      closingTl.addLabel('badge', 0)
      if (items.length) {
        closingTl.from(items, { y: 18, stagger: 0.08, clearProps: 'transform' }, 'badge')
      }
      if (heading) {
        closingTl.from(heading, { y: 26, clearProps: 'transform' }, 'badge+=0.08')
      }
      if (cta) {
        closingTl.from(
          cta,
          { y: 18, scale: 0.94, duration: 0.54, ease: 'back.out(1.4)', clearProps: 'transform' },
          'badge+=0.18'
        )
      }

      if (rings && isDesktop) {
        gsap.fromTo(
          rings,
          { scale: 0.92, yPercent: 5 },
          {
            scale: 1.08,
            yPercent: -5,
            ease: 'none',
            scrollTrigger: {
              id: 'closing-rings-scrub',
              trigger: closing,
              start: 'clamp(top bottom)',
              end: 'clamp(bottom top)',
              scrub: 0.8
            }
          }
        )
      }
    }

    // 8. Footer columns batch reveal
    const footerCols = gsap.utils.toArray<HTMLElement>('[data-footer]')
    if (footerCols.length) {
      ScrollTrigger.batch(footerCols, {
        interval: 0.1,
        batchMax: () => (window.innerWidth >= 1024 ? 3 : 2),
        start: 'top 95%',
        once: true,
        onEnter: (cols) => {
          gsap.fromTo(
            cols,
            { y: 18 },
            {
              y: 0,
              duration: 0.5,
              stagger: 0.08,
              ease: 'power2.out',
              overwrite: true,
              clearProps: 'transform'
            }
          )
        }
      })
    }

    // 9. Enhanced GSAP hover micro-interactions (fine-pointer hover devices only)
    if (canHover) {
      // 9a. Brand logo GO arrow spring nudge
      document.querySelectorAll<HTMLElement>('[data-brand-link]').forEach((brandLink) => {
        const arrow = brandLink.querySelector<SVGPathElement>('[data-logo-arrow]')
        const svg = brandLink.querySelector<SVGSVGElement>('svg')
        const onEnter = () => {
          if (arrow) gsap.to(arrow, { x: 2.5, y: -2.5, duration: 0.32, ease: 'back.out(2.4)', overwrite: 'auto' })
          if (svg) gsap.to(svg, { scale: 1.02, duration: 0.25, ease: 'power2.out', overwrite: 'auto' })
        }
        const onLeave = () => {
          if (arrow) gsap.to(arrow, { x: 0, y: 0, duration: 0.36, ease: 'power3.out', overwrite: 'auto' })
          if (svg) gsap.to(svg, { scale: 1, duration: 0.28, ease: 'power2.out', overwrite: 'auto' })
        }
        brandLink.addEventListener('mouseenter', onEnter)
        brandLink.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          brandLink.removeEventListener('mouseenter', onEnter)
          brandLink.removeEventListener('mouseleave', onLeave)
        })
      })

      // 9b. Navbar links directional underline + quickTo subtle lift
      navLinks.forEach((link) => {
        const underline = link.querySelector<HTMLElement>('[data-nav-underline]')
        const yTo = gsap.quickTo(link, 'y', { duration: 0.22, ease: 'power2.out' })

        const onEnter = () => {
          hoveredNavLinks.add(link)
          yTo(-1.5)
          if (underline) {
            gsap.to(underline, {
              scaleX: 1,
              transformOrigin: 'left center',
              duration: 0.3,
              ease: 'power3.out',
              overwrite: 'auto'
            })
          }
        }
        const onLeave = () => {
          hoveredNavLinks.delete(link)
          yTo(0)
          if (underline && link.getAttribute('aria-current') !== 'location') {
            gsap.to(underline, {
              scaleX: 0,
              transformOrigin: 'right center',
              duration: 0.26,
              ease: 'power2.inOut',
              overwrite: 'auto'
            })
          }
        }
        link.addEventListener('mouseenter', onEnter)
        link.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          link.removeEventListener('mouseenter', onEnter)
          link.removeEventListener('mouseleave', onLeave)
        })
      })

      // 9c. Magnetic CTA buttons & navbar CTA (gsap.quickTo + gsap.utils.clamp + sheen sweep)
      const clampMagnet = gsap.utils.clamp(-6, 6)
      document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((button) => {
        const xTo = gsap.quickTo(button, 'x', { duration: 0.3, ease: 'power3.out' })
        const yTo = gsap.quickTo(button, 'y', { duration: 0.3, ease: 'power3.out' })
        const scaleTo = gsap.quickTo(button, 'scale', { duration: 0.24, ease: 'power2.out' })
        const shine = button.querySelector<HTMLElement>('[data-btn-shine]')

        const onEnter = () => {
          if (button.hasAttribute('disabled')) return
          scaleTo(1.035)
          if (shine) {
            gsap.fromTo(
              shine,
              { xPercent: -160 },
              { xPercent: 260, duration: 0.62, ease: 'power2.out', overwrite: true }
            )
          }
        }
        const onMove = (event: MouseEvent) => {
          if (button.hasAttribute('disabled')) return
          const rect = button.getBoundingClientRect()
          const relX = (event.clientX - (rect.left + rect.width / 2)) * 0.18
          const relY = (event.clientY - (rect.top + rect.height / 2)) * 0.22
          xTo(clampMagnet(relX))
          yTo(clampMagnet(relY) - 2)
        }
        const onLeave = () => {
          xTo(0)
          yTo(0)
          scaleTo(1)
        }
        button.addEventListener('mouseenter', onEnter)
        button.addEventListener('mousemove', onMove)
        button.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          button.removeEventListener('mouseenter', onEnter)
          button.removeEventListener('mousemove', onMove)
          button.removeEventListener('mouseleave', onLeave)
        })
      })

      // 9d. Video links & Opportunity video preview card hover
      document.querySelectorAll<HTMLElement>('[data-video-link]').forEach((link) => {
        const playCircle = link.querySelector<HTMLElement>('[data-play-circle]')
        const thumb = link.querySelector<HTMLElement>('[data-video-thumb]')
        const isCard = link.hasAttribute('data-opp-video')
        const yTo = isCard ? gsap.quickTo(link, 'y', { duration: 0.28, ease: 'power2.out' }) : null

        const onEnter = () => {
          yTo?.(-4)
          if (playCircle) gsap.to(playCircle, { scale: 1.14, duration: 0.34, ease: 'back.out(2.2)', overwrite: 'auto' })
          if (thumb) gsap.to(thumb, { scale: 1.07, duration: 0.4, ease: 'power2.out', overwrite: 'auto' })
        }
        const onLeave = () => {
          yTo?.(0)
          if (playCircle) gsap.to(playCircle, { scale: 1, duration: 0.3, ease: 'power3.out', overwrite: 'auto' })
          if (thumb) gsap.to(thumb, { scale: 1, duration: 0.36, ease: 'power2.out', overwrite: 'auto' })
        }
        link.addEventListener('mouseenter', onEnter)
        link.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          link.removeEventListener('mouseenter', onEnter)
          link.removeEventListener('mouseleave', onLeave)
        })
      })

      // 9e. Opportunity feature rows hover
      document.querySelectorAll<HTMLElement>('[data-opp-row]').forEach((row) => {
        const icon = row.querySelector<HTMLElement>('[data-opp-icon]')
        const xTo = gsap.quickTo(row, 'x', { duration: 0.28, ease: 'power2.out' })
        const onEnter = () => {
          xTo(6)
          if (icon) gsap.to(icon, { scale: 1.14, rotation: 6, duration: 0.36, ease: 'back.out(2)', overwrite: 'auto' })
        }
        const onLeave = () => {
          xTo(0)
          if (icon) gsap.to(icon, { scale: 1, rotation: 0, duration: 0.32, ease: 'power3.out', overwrite: 'auto' })
        }
        row.addEventListener('mouseenter', onEnter)
        row.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          row.removeEventListener('mouseenter', onEnter)
          row.removeEventListener('mouseleave', onLeave)
        })
      })

      // 9f. Benefit cards hover elevation + icon spring pop
      benefitCards.forEach((card) => {
        const icon = card.querySelector<HTMLElement>('[data-icon]')
        const yTo = gsap.quickTo(card, 'y', { duration: 0.3, ease: 'power2.out' })
        const scaleTo = gsap.quickTo(card, 'scale', { duration: 0.3, ease: 'power2.out' })

        const onEnter = () => {
          yTo(-7)
          scaleTo(1.015)
          if (icon) gsap.to(icon, { scale: 1.12, rotation: -6, duration: 0.36, ease: 'back.out(2)', overwrite: 'auto' })
        }
        const onLeave = () => {
          yTo(0)
          scaleTo(1)
          if (icon) gsap.to(icon, { scale: 1, rotation: 0, duration: 0.32, ease: 'power3.out', overwrite: 'auto' })
        }
        card.addEventListener('mouseenter', onEnter)
        card.addEventListener('mouseleave', onLeave)
        cleanups.push(() => {
          card.removeEventListener('mouseenter', onEnter)
          card.removeEventListener('mouseleave', onLeave)
        })
      })
    }

    return () => {
      cleanups.forEach((fn) => fn())
    }
  }
)

// Refresh ScrollTrigger once web fonts settle so trigger positions match final line wraps
if ('fonts' in document) {
  document.fonts.ready.then(() => ScrollTrigger.refresh())
}
window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true })
