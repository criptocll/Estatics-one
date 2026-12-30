import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LogIn, Mail } from 'lucide-react';
import { signInWithEmail, signUpWithEmail } from '../lib/firebase.ts';

interface OwnerLoginViewProps {
  salonName: string;
  onBack: () => void;
  onAuthenticated: () => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: string }).code)
      : '';

  if (code === 'auth/popup-closed-by-user') {
    return 'Se cerró la ventana de inicio de sesión. Intenta nuevamente.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Correo o contraseña incorrectos.';
  }
  if (code === 'auth/user-not-found') {
    return 'No existe una cuenta registrada con ese correo.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este correo ya tiene una cuenta. Selecciona "Iniciar sesión".';
  }
  if (code === 'auth/weak-password') {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'El acceso con correo y contraseña aún no está habilitado en Firebase Console.';
  }
  if (code === 'auth/invalid-email') {
    return 'Ingresa un correo electrónico válido.';
  }
  return 'No pudimos iniciar sesión. Verifica tu correo y contraseña.';
}

export function OwnerLoginView({ salonName, onBack, onAuthenticated }: OwnerLoginViewProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email.trim(), password);
      } else {
        await signUpWithEmail(email.trim(), password);
      }
      onAuthenticated();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f5f4] px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-1 text-xs font-medium text-[#6c5b62] transition hover:text-[#261d21]"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a reservas
        </button>

        <div className="mt-6 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#9b4d6a] text-white shadow-sm">
            <LogIn className="h-6 w-6" />
          </div>
          <h1 className="font-display mt-4 text-4xl font-semibold text-[#261d21]">Bienvenida</h1>
          <p className="mt-1 text-sm text-[#6c5b62]">
            Entra o crea tu cuenta · {salonName}
          </p>
        </div>

        <div className="mt-7 rounded-3xl border border-[#efe8e5] bg-white p-6 shadow-xs">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-2xl border border-[#e7c4cd] bg-[#fdf3f5] px-4 py-3 text-xs leading-relaxed text-[#7f2f45]"
            >
              {error}
            </div>
          )}

          <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3.5">
            <div>
              <label htmlFor="owner-email" className="block text-xs font-medium text-[#4f4147]">
                Correo
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#8d7c83]" />
                <input
                  id="owner-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="min-h-[48px] w-full rounded-2xl border border-[#e8e0dd] bg-white py-2.5 pr-4 pl-10 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-xs font-medium text-[#4f4147]">
                Contraseña
              </label>
              <div className="relative mt-1.5">
                <input
                  id="owner-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="min-h-[48px] w-full rounded-2xl border border-[#e8e0dd] bg-white py-2.5 pr-11 pl-4 text-sm text-[#261d21] placeholder:text-[#a6969c] focus:border-[#9b4d6a] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute top-1/2 right-1.5 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-[#6c5b62] hover:bg-[#f2ecea]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[#9b4d6a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#833e58] disabled:opacity-60"
            >
              {loading
                ? 'Verificando...'
                : mode === 'signin'
                  ? 'Continuar'
                  : 'Crear cuenta'}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[#6c5b62]">
            {mode === 'signin' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
                setError(null);
              }}
              className="font-semibold text-[#9b4d6a] hover:underline"
            >
              {mode === 'signin' ? 'Crea una' : 'Inicia sesión'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
