import { ArrowLeft } from 'lucide-react';
import type { WorkspaceSection } from './section-types';
import { SECTION_LABELS } from './section-types';

type Props = {
  section: Exclude<WorkspaceSection, 'home'>;
  companyName: string;
  onBack: () => void;
};

export default function ModuleHeader({ section, companyName, onBack }: Props) {
  return (
    <section className="module-page-head">
      <button type="button" className="secondary" onClick={onBack}>
        <ArrowLeft size={16} /> Volver a los apartados
      </button>
      <div>
        <div className="eyebrow">APARTADO DE TRABAJO</div>
        <h1>{SECTION_LABELS[section]}</h1>
        <p>
          {section === 'superadmin'
            ? 'Consola global de plataforma · acceso validado por Supabase.'
            : companyName
              ? `Empresa activa: ${companyName}`
              : 'Registra tu primera empresa para habilitar los demás apartados.'}
        </p>
      </div>
    </section>
  );
}
