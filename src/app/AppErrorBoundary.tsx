import React from 'react';
import './app-error-boundary.css';

type Props = { children: React.ReactNode };
type State = { message: string | null };

export default class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { message: null };

  static getDerivedStateFromError(error: Error): State {
    return { message: error?.message || 'Ocurrió un error inesperado al mostrar esta pantalla.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('SIDE_RENDER_ERROR', error, info.componentStack);
  }

  render() {
    if (this.state.message) {
      return (
        <main className="side-runtime-error" role="alert">
          <section className="side-runtime-error-card">
            <div className="side-runtime-error-brand"><span>S</span><b>SIDE</b></div>
            <p className="side-runtime-error-kicker">RECUPERACIÓN DE LA APLICACIÓN</p>
            <h1>No pudimos mostrar este apartado</h1>
            <p className="side-runtime-error-copy">
              La aplicación encontró un error al cargar una pantalla. Tu información guardada en Supabase no se elimina por este mensaje.
            </p>
            <details className="side-runtime-error-details">
              <summary>Ver detalle técnico</summary>
              <code>{this.state.message}</code>
            </details>
            <button type="button" onClick={() => window.location.reload()}>
              Volver a cargar SIDE
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
