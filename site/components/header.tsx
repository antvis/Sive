import { localeHref, messages, type Locale } from '../i18n.ts';
import { Logo } from './logo.tsx';

export function Header({ locale, path }: { locale: Locale; path: string }) {
  const t = messages[locale];
  const otherLocale = locale === 'en' ? 'zh' : 'en';
  const language = otherLocale === 'zh' ? 'zh-CN' : 'en';

  return (
    <header className="header">
      <div className="nav-wrap">
        <Logo locale={locale} />
        <div className="header-actions">
          <nav className="site-nav" aria-label={t.navigation}>
            <a
              className="button nav-download"
              href={localeHref('/#download', locale)}
              aria-label={t.download}
            >
              <span className="nav-download-label">{t.download}</span>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
              </svg>
            </a>
            <a
              className="nav-blog"
              href={localeHref('/blog/', locale)}
              aria-current={path === '/blog/' ? 'page' : path.startsWith('/blog/') ? 'true' : undefined}
            >
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="2" />
                <path d="M8 8h8M8 12h8M8 16h5" />
              </svg>
              {t.blog}
            </a>
          </nav>
          <a
            className="header-github"
            aria-label="GitHub"
            href="https://github.com/antvis/Sive"
            target="_blank"
            rel="noreferrer"
          >
            <img src="/assets/icons/github.svg" alt="" width={19} height={19} />
            <span>GitHub</span>
          </a>
          <a
            className="language-switch"
            href={localeHref(path, otherLocale)}
            lang={language}
            hrefLang={language}
            aria-label={t.switchLanguage}
            title={t.switchLanguage}
          >
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <path d="M3 12h18" />
            </svg>
          </a>
        </div>
      </div>
    </header>
  );
}
