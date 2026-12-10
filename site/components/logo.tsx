import { localeHref, messages, type Locale } from '../i18n.ts';

export function Logo({ locale }: { locale: Locale }) {
  return (
    <a className="logo" href={localeHref('/', locale)} aria-label={messages[locale].home}>
      <img
        src="https://mdn.alipayobjects.com/huamei_qa8qxu/afts/img/A*A-lcQbVTpjwAAAAAAAAAAAAADmJ7AQ/original"
        alt="AntV"
        width={82}
        height={28}
      />
      <span className="logo-divider" aria-hidden="true" />
      <span className="logo-product">
        <span>Sive</span>
      </span>
    </a>
  );
}
