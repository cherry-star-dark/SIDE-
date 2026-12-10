import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Bell,
  CalendarDays,
  BriefcaseBusiness,
  Building2,
  Calculator,
  ClipboardList,
  CreditCard,
  Database,
  FileSpreadsheet,
  FileText,
  Files,
  ListTodo,
  Gauge,
  ClipboardCheck,
  UserCheck,
  Home,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  ShieldCheck,
  Target,
  UserRound,
  Users,
  Wallet,
  Layers3,
  Rocket,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { WorkspaceSection } from './section-types';
import { SECTION_LABELS } from './section-types';
import './module-navigation.css';

type DesktopMenuMode = 'expanded' | 'compact' | 'hidden';
const DESKTOP_MENU_KEY = 'side.desktop-menu-mode';

function readDesktopMenuMode(): DesktopMenuMode {
  try {
    const value = window.localStorage.getItem(DESKTOP_MENU_KEY);
    return value === 'compact' || value === 'hidden' || value === 'expanded' ? value : 'expanded';
  } catch {
    return 'expanded';
  }
}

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
  { id: 'collaboration', icon: Users, requiresCompany: true },
  { id: 'calendar', icon: CalendarDays, requiresCompany: true },
  { id: 'notifications', icon: Bell, requiresCompany: true },
  { id: 'businessDashboard', icon: Gauge, requiresCompany: true },
  { id: 'documents', icon: Files, requiresCompany: true },
  { id: 'tasks', icon: ListTodo, requiresCompany: true },
  { id: 'approvals', icon: ClipboardCheck, requiresCompany: true },
  { id: 'tracking', icon: UserCheck, requiresCompany: true },
  { id: 'strategic', icon: Sparkles, requiresCompany: true },
  { id: 'growth', icon: Rocket, requiresCompany: true },
  { id: 'enterprise300', icon: Layers3, requiresCompany: true },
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
  const [desktopMode, setDesktopMode] = useState<DesktopMenuMode>(() => readDesktopMenuMode());
  const isElectronRuntime = typeof window !== 'undefined' && (window.location.protocol === 'file:' || /electron/i.test(navigator.userAgent));
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const desktopNavRef = useRef<HTMLElement>(null);

  useEffect(() => {
    try { window.localStorage.setItem(DESKTOP_MENU_KEY, desktopMode); } catch { /* La navegación sigue funcionando si el almacenamiento está bloqueado. */ }
  }, [desktopMode]);

  // Mantener visible el apartado activo sin desplazar toda la ventana.
  useEffect(() => {
    const navElement = desktopNavRef.current;
    const activeItem = navElement?.querySelector<HTMLElement>('.side-menu-item[aria-current="page"]');
    if (!navElement || !activeItem) return;
    const navRect = navElement.getBoundingClientRect();
    const itemRect = activeItem.getBoundingClientRect();
    if (itemRect.top < navRect.top) navElement.scrollTop -= navRect.top - itemRect.top + 8;
    else if (itemRect.bottom > navRect.bottom) navElement.scrollTop += itemRect.bottom - navRect.bottom + 8;
  }, [active, desktopMode]);

  const setMenuMode = (mode: DesktopMenuMode) => setDesktopMode(mode);

  const visibleItems = items.filter((item) =>
    (!item.superAdminOnly || isSuperAdmin)
    && !(isSuperAdmin && item.id === 'departments')
    && (!item.departmentCode || departmentCodes.includes(item.departmentCode)),
  );

  // The active title is independent from permission-filtered menu items. It never
  // falls back to "Inicio" while another section is already open.
  const activeLabel = SECTION_LABELS[active];

  useEffect(() => {
    const closeDesktopDrawer = () => {
      if (window.innerWidth > 900) setIsOpen(false);
    };
    window.addEventListener('resize', closeDesktopDrawer);
    return () => window.removeEventListener('resize', closeDesktopDrawer);
  }, []);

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

  const renderItems = (compact = false, mobile = false) => visibleItems.map(({ id, icon: Icon, requiresCompany }) => (
    <button
      key={id}
      type="button"
      className={`side-menu-item ${active === id ? 'active' : ''}`}
      aria-current={active === id ? 'page' : undefined}
      aria-label={SECTION_LABELS[id]}
      title={SECTION_LABELS[id]}
      disabled={Boolean(requiresCompany && !hasCompany)}
      onClick={() => { onNavigate(id); if (mobile) setIsOpen(false); }}
    >
      <Icon size={18} aria-hidden="true" />
      <span className="side-menu-item-label">{SECTION_LABELS[id]}</span>
      {!compact && active === id && <span className="side-menu-item-current">ESTÁS AQUÍ</span>}
    </button>
  ));

  const renderActiveContext = () => (
    <div className="side-menu-open-current" role="status" aria-live="polite">
      <span className="side-menu-open-current-label">ESTÁS EN</span>
      <div className="side-menu-open-current-value">
        <strong>{activeLabel}</strong>
        <span className="side-menu-open-current-badge">ACTUAL</span>
      </div>
    </div>
  );

  return (
    <div className="side-menu-shell" data-desktop-mode={desktopMode}>
      {/* En escritorio, la navegación permanece visible junto al área de trabajo. */}
      <aside id="side-primary-desktop-menu" className="side-menu-desktop" aria-label="Menú principal">
        <div className="side-menu-drawer-head">
          <div className="side-menu-brand">
            <span className="side-menu-brand-mark"><img src="./assets/side-logo.png" alt="" /></span>
            <div className="side-menu-brand-copy">
              <b>SIDE</b>
              <small>Menú principal</small>
            </div>
          </div>
          <div className="side-menu-desktop-controls">
            {desktopMode === 'expanded' ? (
              <>
                <button type="button" className="side-menu-control" onClick={() => setMenuMode('compact')} aria-label="Replegar menú a iconos" title="Replegar menú"><PanelLeftClose size={18} /></button>
                <button type="button" className="side-menu-control" onClick={() => setMenuMode('hidden')} aria-label="Ocultar menú y ampliar el área de trabajo" title="Ocultar menú"><X size={18} /></button>
              </>
            ) : (
              <>
                <button type="button" className="side-menu-control" onClick={() => setMenuMode('expanded')} aria-label="Expandir menú con nombres" title="Expandir menú"><PanelLeftOpen size={18} /></button>
                <button type="button" className="side-menu-control" onClick={() => setMenuMode('hidden')} aria-label="Ocultar menú y ampliar el área de trabajo" title="Ocultar menú"><X size={18} /></button>
              </>
            )}
          </div>
        </div>
        {desktopMode !== 'compact' && renderActiveContext()}
        <nav ref={desktopNavRef} className="side-menu-list" aria-label="Apartados de trabajo">
          {renderItems(desktopMode === 'compact', false)}
        </nav>
        <div className="side-menu-drawer-foot">
          <b>SIDE</b>
          <span>Sistema de inteligencia empresarial</span>
        </div>
      </aside>
      {desktopMode === 'hidden' && (
        <button type="button" className="side-menu-reopen" onClick={() => setMenuMode('expanded')} aria-label="Volver a mostrar el menú principal" aria-controls="side-primary-desktop-menu" aria-expanded={false} title="Mostrar menú">
          <PanelLeftOpen size={18} /><span>Menú</span>
        </button>
      )}

      {/* En Electron no se monta el drawer móvil ni su portal; evita cualquier overlay sobre el área derecha. */}
      {!isElectronRuntime && <div className="side-menu-mobile">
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
                  <span className="side-menu-brand-mark"><img src="./assets/side-logo.png" alt="" /></span>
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
              {renderActiveContext()}
              <nav ref={desktopNavRef} className="side-menu-list" aria-label="Apartados de trabajo">
                {renderItems(false, true)}
              </nav>
              <div className="side-menu-drawer-foot">
                <b>SIDE</b>
                <span>Sistema de inteligencia empresarial</span>
              </div>
            </aside>
          </div>,
          document.body,
        )}
      </div>}
    </div>
  );
}
