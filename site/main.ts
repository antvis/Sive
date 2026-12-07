import { initInstallerDownloads } from './installers.ts';

initInstallerDownloads();
document.querySelector<HTMLElement>('#year')!.textContent = String(new Date().getFullYear());
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function initScrollEffects() {
  const navDownload = document.querySelector<HTMLElement>('.nav-download')!;
  if (typeof IntersectionObserver !== 'function') {
    navDownload.hidden = false;
    return;
  }

  const heroCopyObserver = new IntersectionObserver(([entry]) => {
    navDownload.hidden = entry.boundingClientRect.bottom > 0;
  });
  heroCopyObserver.observe(document.querySelector('.hero-copy')!);

  const scenes = [...document.querySelectorAll<HTMLElement>('.demo-scene')];
  const chapterNav = document.querySelector<HTMLElement>('.chapter-progress')!;
  const chapterLinks = [...chapterNav.querySelectorAll('a')];
  const sceneObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        chapterNav.classList.add('is-visible');
        chapterLinks.forEach((link, index) => {
          if (index === Number((entry.target as HTMLElement).dataset.step))
            link.setAttribute('aria-current', 'step');
          else link.removeAttribute('aria-current');
        });
      }
    },
    { rootMargin: '-20% 0px -35% 0px' },
  );
  scenes.forEach((scene) => sceneObserver.observe(scene));
  const storyBounds = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) chapterNav.classList.remove('is-visible');
    },
    { threshold: 0.2 },
  );
  storyBounds.observe(document.querySelector<HTMLElement>('.hero')!);
  storyBounds.observe(document.querySelector<HTMLElement>('.download')!);

  // Keep complete heading text in the DOM for layout and screen readers.
  const typedHeadings = [...document.querySelectorAll<HTMLElement>('.scene-copy h2, .story-intro h2')];
  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.45 },
  );
  for (const heading of typedHeadings) {
    heading.setAttribute('aria-label', heading.textContent);
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    let index = 0;
    for (const node of nodes) {
      const fragment = document.createDocumentFragment();
      for (const char of Array.from(node.data)) {
        const span = document.createElement('span');
        span.className = 'type-character';
        span.setAttribute('aria-hidden', 'true');
        span.style.setProperty('--character', String(index++));
        span.textContent = char;
        fragment.append(span);
      }
      node.replaceWith(fragment);
    }
    if (reducedMotion.matches) heading.classList.add('is-revealed');
    else {
      revealObserver.observe(heading);
      heading.classList.add('reveal-pending');
    }
  }

  const descriptions = [...document.querySelectorAll('.hero-description, .scene-copy > p')];
  const segmenter =
    typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' })
      : null;
  for (const paragraph of descriptions) {
    if (!segmenter) continue;
    const words = [...segmenter.segment(paragraph.textContent.trim().replace(/\s+/g, ' '))];
    paragraph.replaceChildren(
      ...words.map(({ segment }, index) => {
        const span = document.createElement('span');
        span.className = 'wave-word';
        span.style.setProperty('--word', String(index));
        span.textContent = segment;
        return span;
      }),
    );
    if (reducedMotion.matches) paragraph.classList.add('is-revealed');
    else {
      revealObserver.observe(paragraph);
      paragraph.classList.add('reveal-pending');
    }
  }

  const revealBlocks = [...document.querySelectorAll('.scene-demo, .download')];
  for (const block of revealBlocks) {
    if (reducedMotion.matches) block.classList.add('is-revealed');
    else {
      revealObserver.observe(block);
      block.classList.add('reveal-pending');
    }
  }

  reducedMotion.addEventListener?.('change', (event) => {
    if (event.matches) {
      [...typedHeadings, ...descriptions, ...revealBlocks].forEach((element) =>
        element.classList.add('is-revealed'),
      );
    }
  });
}

// Dynamic imports keep optional animation failures isolated after bundling.
import('./hero.ts').catch((error) => console.warn('Hero animation unavailable', error));
import('./download.ts').catch((error) => console.warn('Download animation unavailable', error));

initScrollEffects();
