import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, LogIn, Mail } from 'lucide-react';
import { signInWithEmail, signInWithGoogle, signUpWithEmail } from '../lib/firebase.ts';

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
    return 'El acceso con correo y contraseña aún no está habilitado en Firebase Console. Usa "Continuar con Google".';
  }
  if (code === 'auth/invalid-email') {
    return 'Ingresa un correo electrónico válido.';
  }
  return 'No pudimos iniciar sesión. Verifica tus datos o intenta con Google.';
}

export function OwnerLoginView({ salonName, onBack, onAuthenticated }: OwnerLoginViewProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      onAuthenticated();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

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

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={googleLoading || loading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-2xl border border-[#e8e0dd] bg-white px-4 py-3 text-sm font-medium text-[#261d21] transition hover:bg-[#f8f5f4] disabled:opacity-60"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            {googleLoading ? 'Conectando...' : 'Continuar con Google'}
          </button>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#efe8e5]" />
            <span className="text-xs text-[#8d7c83]">o</span>
            <div className="h-px flex-1 bg-[#efe8e5]" />
          </div>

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
              disabled={loading || googleLoading}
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
