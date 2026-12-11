'use client';
import Link from 'next/link';
import { useRef } from 'react';
import PolpoIcon from './PolpoIcon';
export default function Navbar() {
  const menu = useRef<HTMLDetailsElement>(null);
  function close() { if (menu.current) menu.current.open = false; }
  return <header className="a-header"><Link className="a-skip" href="#main-content">Salta al contenuto</Link><Link className="a-logo" href="/" aria-label="Polpo AI, homepage"><PolpoIcon name="polpo" className="a-brand-mark" /> Polpo<span>AI</span></Link><nav aria-label="Navigazione principale"><Link href="/soluzioni">Soluzioni</Link><Link href="/settori">Settori</Link><Link href="/metodo">Metodo</Link></nav><Link className="a-header-contact" href="/contatti">Parliamone <PolpoIcon name="outward" /></Link><details ref={menu} className="a-menu" onKeyDown={event => { if (event.key === 'Escape' && menu.current?.open) { event.preventDefault(); close(); menu.current.querySelector('summary')?.focus(); } }}><summary>Menu <PolpoIcon name="menu" className="a-menu-open" /><PolpoIcon name="close" className="a-menu-close" /></summary><nav aria-label="Navigazione mobile"><Link href="/soluzioni" onClick={close}>Soluzioni</Link><Link href="/settori" onClick={close}>Settori</Link><Link href="/metodo" onClick={close}>Metodo</Link><Link href="/contatti" onClick={close}>Analisi gratuita</Link></nav></details></header>;
}
