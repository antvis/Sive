import { localeHref, messages, type Locale } from '../i18n.ts';
import { Logo } from './logo.tsx';

export function Footer({ locale }: { locale: Locale }) {
  const t = messages[locale];
  const github = 'https://github.com/antvis/Sive';
  const readme = `${github}/blob/main/README${locale === 'zh' ? '.zh-CN' : ''}.md`;
  const ava = `https://ava.antv.vision/${locale === 'zh' ? 'zh/' : ''}`;
  const groups = [
    {
      title: t.product,
      links: [
        [t.connect, localeHref('/#connect', locale)],
        [t.ask, localeHref('/#ask', locale)],
        [t.analyze, localeHref('/#analyze', locale)],
        [t.insight, localeHref('/#insight', locale)],
      ],
    },
    {
      title: t.project,
      links: [
        [t.blog, localeHref('/blog/', locale)],
        [t.downloadSive, localeHref('/#download', locale)],
        [t.overview, readme],
        [t.releases, `${github}/releases`],
        [t.license, `${github}/blob/main/LICENSE`],
      ],
    },
    {
      title: t.community,
      links: [
        ['GitHub', github],
        [t.feedback, `${github}/issues`],
        [t.contributing, `${readme}#-${locale === 'zh' ? '参与贡献' : 'contributing'}`],
      ],
    },
    {
      title: t.ecosystem,
      links: [
        ['AntV', 'https://antv.antgroup.com/'],
        ['AVA', ava],
        ['G2', 'https://g2.antv.vision/'],
        ['G6', 'https://g6.antv.vision/'],
        ['GPT-Vis', 'https://gpt-vis.antv.vision/'],
        ['Infographic', 'https://infographic.antv.vision/'],
      ],
    },
  ];

  return (
    <footer className="footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Logo locale={locale} />
          <p>{t.brand}</p>
          <a className="footer-powered" href={ava} target="_blank" rel="noreferrer">
            {t.powered} <span aria-hidden="true">↗</span>
          </a>
        </div>
        <nav className="footer-links" aria-label={t.footerNavigation}>
          {groups.map(({ title, links }) => (
            <div key={title}>
              <h3>{title}</h3>
              {links.map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  target={href.startsWith('https:') ? '_blank' : undefined}
                  rel={href.startsWith('https:') ? 'noreferrer' : undefined}
                >
                  {label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </div>
      <div className="footer-bottom">
        <span>
          © <span id="year">{new Date().getFullYear()}</span> AntV AI Visualization Team
        </span>
        <span className="footer-tagline">See it Live, Share it Real.</span>
      </div>
    </footer>
  );
}
