import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  BriefcaseBusiness,
  Building2,
  Calculator,
  ClipboardList,
  CreditCard,
  Database,
  FileSpreadsheet,
  FileText,
  Home,
  Menu,
  ShieldCheck,
  Target,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { WorkspaceSection } from './section-types';
import { SECTION_LABELS } from './section-types';
import './module-navigation.css';

type Props = {
  active: WorkspaceSection;
  hasCompany: boolean;
  onNavigate: (section: WorkspaceSection) => void;
  isSuperAdmin?: boolean;
  departmentCodes?: string[];
};

type NavigationItem = {
  id: WorkspaceSection;
  icon: LucideIcon;
  requiresCompany?: boolean;
  superAdminOnly?: boolean;
  departmentCode?: string;
};

const items: NavigationItem[] = [
  { id: 'home', icon: Home },
  { id: 'companies', icon: Building2 },
  { id: 'departments', icon: Users, requiresCompany: true },
  { id: 'management', icon: Target, requiresCompany: true, departmentCode: 'administration' },
  { id: 'analytics', icon: BarChart3, requiresCompany: true, departmentCode: 'administration' },
  { id: 'budget', icon: Wallet, requiresCompany: true, departmentCode: 'finance' },
  { id: 'accounting', icon: Calculator, requiresCompany: true, departmentCode: 'accounting' },
  { id: 'planning', icon: ClipboardList, requiresCompany: true, departmentCode: 'administration' },
  { id: 'master', icon: FileSpreadsheet, requiresCompany: true, departmentCode: 'finance' },
  { id: 'data', icon: Database, requiresCompany: true, departmentCode: 'administration' },
  { id: 'decisions', icon: BriefcaseBusiness, requiresCompany: true, departmentCode: 'administration' },
  { id: 'licenses', icon: CreditCard },
  { id: 'policies', icon: FileText },
  { id: 'account', icon: UserRound },
  { id: 'superadmin', icon: ShieldCheck, superAdminOnly: true },
];

export default function ModuleNavigation({
  active,
  hasCompany,
  onNavigate,
  isSuperAdmin = false,
  departmentCodes = [],
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  const visibleItems = items.filter((item) =>
    (!item.superAdminOnly || isSuperAdmin)
    && !(isSuperAdmin && item.id === 'departments')
    && (!item.departmentCode || departmentCodes.includes(item.departmentCode)),
  );

  // The active title is independent from permission-filtered menu items. It never
  // falls back to "Inicio" while another section is already open.
  const activeLabel = SECTION_LABELS[active];

  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const closeOnKeyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) return;

      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.getAttribute('aria-hidden') !== 'true');

      if (!focusable.length) {
        event.preventDefault();
        drawerRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;

      if (event.shiftKey && (current === first || !drawerRef.current.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || !drawerRef.current.contains(current))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', closeOnKeyboard);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnKeyboard);
      toggleRef.current?.focus();
    };
  }, [isOpen]);

  const selectSection = (section: WorkspaceSection) => {
    onNavigate(section);
    setIsOpen(false);
  };

  return (
    <div className="side-menu-shell">
      <div className="side-menu-toolbar">
        <button
          type="button"
          ref={toggleRef}
          className="side-menu-toggle"
          aria-label={isOpen ? 'Cerrar menú principal' : 'Abrir menú principal'}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls="side-primary-menu"
          onClick={() => setIsOpen((value) => !value)}
        >
          {isOpen ? <X size={19} aria-hidden="true" /> : <Menu size={19} aria-hidden="true" />}
          <span>{isOpen ? 'Cerrar menú' : 'Menú'}</span>
        </button>
        <span className="side-menu-current" aria-live="polite">
          Apartado actual: <b>{activeLabel}</b>
        </span>
      </div>

      {isOpen && createPortal(
        <div className="side-menu-portal-root">
          <button
            type="button"
            className="side-menu-backdrop"
            aria-label="Cerrar menú de navegación"
            tabIndex={-1}
            onClick={() => setIsOpen(false)}
          />
          <aside
            ref={drawerRef}
            id="side-primary-menu"
            className="side-menu-drawer is-open"
            role="dialog"
            aria-modal="true"
            aria-labelledby="side-menu-title"
            tabIndex={-1}
          >
            <div className="side-menu-drawer-head">
              <div className="side-menu-brand">
                <span className="side-menu-brand-mark">S</span>
                <div>
                  <b>SIDE</b>
                  <small id="side-menu-title">Menú principal</small>
                </div>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                className="side-menu-close"
                onClick={() => setIsOpen(false)}
                aria-label="Cerrar menú"
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>

            <nav className="side-menu-list" aria-label="Apartados de trabajo">
              {visibleItems.map(({ id, icon: Icon, requiresCompany }) => (
                <button
                  key={id}
                  type="button"
                  className={`side-menu-item ${active === id ? 'active' : ''}`}
                  aria-current={active === id ? 'page' : undefined}
                  disabled={Boolean(requiresCompany && !hasCompany)}
                  onClick={() => selectSection(id)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{SECTION_LABELS[id]}</span>
                </button>
              ))}
            </nav>

            <div className="side-menu-drawer-foot">
              <b>SIDE</b>
              <span>Sistema de inteligencia empresarial</span>
            </div>
          </aside>
        </div>,
        document.body,
      )}
    </div>
  );
}
