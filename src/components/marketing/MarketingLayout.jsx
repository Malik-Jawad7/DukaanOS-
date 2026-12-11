import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import LogoMark from '../brand/LogoMark';
import WhatsAppButton from './WhatsAppButton';
import { useApp } from '../../context/AppContext';
import { destinationFor } from '../../lib/session';

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/features', label: 'Features' },
  { to: '/solutions', label: 'Solutions' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export default function MarketingLayout() {
  const [open, setOpen] = useState(false);
  const { auth } = useApp();
  const continueTo = destinationFor(auth);

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#F7F6F3]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <LogoMark />
          <nav className="hidden items-center gap-6 lg:flex">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => `text-sm ${isActive ? 'font-semibold text-slate-950' : 'text-slate-600 hover:text-slate-950'}`}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">
            {continueTo ? (
              <Link to={continueTo} className="rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                Open workspace
              </Link>
            ) : (
              <>
                <Link to="/signin" className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-white">
                  Sign In
                </Link>
                <Link to="/signup" className="rounded-lg bg-[#0F172A] px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                  Get Started
                </Link>
              </>
            )}
          </div>
          <button type="button" className="rounded-lg p-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>
      {open && (
        <div className="fixed inset-0 z-50 bg-[#0B1324] text-white lg:hidden">
          <div className="flex items-center justify-between px-4 py-4">
            <LogoMark light />
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)}>
              <X />
            </button>
          </div>
          <div className="flex flex-col gap-1 px-4">
            {LINKS.map((link) => (
              <Link key={link.to} to={link.to} onClick={() => setOpen(false)} className="rounded-lg px-3 py-3 text-lg">
                {link.label}
              </Link>
            ))}
            <Link to="/signin" onClick={() => setOpen(false)} className="mt-4 rounded-lg border border-white/20 px-3 py-3 text-center">
              Sign In
            </Link>
            <Link to="/signup" onClick={() => setOpen(false)} className="rounded-lg bg-emerald-500 px-3 py-3 text-center font-semibold text-slate-950">
              Get Started
            </Link>
          </div>
        </div>
      )}
      <Outlet />
      <WhatsAppButton />
      <footer className="border-t border-slate-800 bg-[#0B1324] text-slate-300">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:grid-cols-2 lg:grid-cols-6">
          <div className="sm:col-span-2">
            <LogoMark to="/" light />
            <p className="mt-4 max-w-xs text-sm leading-6 text-slate-400">One workspace for managing sales, inventory, purchases and payments. Keep your business operations organized in one place.</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Product</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm">
              <Link className="hover:text-white" to="/features">Features</Link>
              <Link className="hover:text-white" to="/solutions">Solutions</Link>
              <Link className="hover:text-white" to="/pricing">Pricing</Link>
              <Link className="hover:text-white" to="/signup">Get Started</Link>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Company</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm">
              <Link className="hover:text-white" to="/about">About</Link>
              <Link className="hover:text-white" to="/contact">Contact</Link>
              <Link className="hover:text-white" to="/signin">Sign In</Link>
              <Link className="hover:text-white" to="/signup">Sign Up</Link>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Legal</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm">
              <Link className="hover:text-white" to="/privacy">Privacy Policy</Link>
              <Link className="hover:text-white" to="/terms">Terms & Conditions</Link>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Contact</p>
            <div className="mt-4 flex flex-col gap-2.5 text-sm">
              <Link className="hover:text-white" to="/contact">Contact Us</Link>
              <Link className="hover:text-white" to="/contact">Send a Message</Link>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>© 2026 DukaanOS. All rights reserved.</p>
            <p>Sales, inventory and business management in one workspace.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
