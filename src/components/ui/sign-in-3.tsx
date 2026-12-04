import React, { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  EyeIcon,
  EyeOffIcon,
  Mail,
  Phone,
  ShieldCheck,
  Stamp,
  StarIcon,
  Store,
  Wallet,
} from 'lucide-react';
import { useLoyalty } from '@/context/LoyaltyContext';
import { OfflineIndicator, PWAInstallButton } from '@/components/pwa-install-banner';
import { FancyButton } from '@/components/ui/fancy-button';
import { GlassIrisOrb } from '@/components/ui/glass-iris-orb';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/sign-in-3-utils/avatar';
import { Button } from '@/components/ui/sign-in-3-utils/button';
import { Checkbox } from '@/components/ui/sign-in-3-utils/checkbox';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/sign-in-3-utils/field';
import { Icons } from '@/components/ui/sign-in-3-utils/icons';
import { Input } from '@/components/ui/sign-in-3-utils/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/sign-in-3-utils/input-group';
import { animateRiseIn, animateStaggerChildren } from '@/lib/motion';
import { applyAuthPersistence } from '@/lib/firebase';

type AuthMode = 'login' | 'register';
type CredentialMethod = 'email' | 'phone';
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

export function SignIn() {
  const id = useId();
  const leftColRef = useRef<HTMLDivElement | null>(null);
  const rightCardRef = useRef<HTMLDivElement | null>(null);

  const {
    signInWithGoogle,
    signInWithApple,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    signInWithPhone,
    signUpWithPhone,
    walletCards,
    openLocalWalletMode,
  } = useLoyalty();

  const [mode, setMode] = useState<AuthMode>('login');
  const [method, setMethod] = useState<CredentialMethod>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formInfo, setFormInfo] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState<number | null>(null);
  const [lockRemainingSec, setLockRemainingSec] = useState(0);

  useEffect(() => {
    if (!lockedUntilMs) {
      setLockRemainingSec(0);
      return;
    }
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      setLockRemainingSec(remaining);
      if (remaining <= 0) {
        setLockedUntilMs(null);
        setFailedAttempts(0);
        setFormError(null);
      }
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs]);

  useEffect(() => {
    const anims = animateStaggerChildren(leftColRef.current, '[data-iris-animate]', 40, 55);
    const rightAnim = animateRiseIn(rightCardRef.current, 140, 560);
    return () => {
      anims.forEach((a) => a.cancel());
      rightAnim?.cancel();
    };
  }, []);

  const handleOAuth = async (providerFn: () => Promise<void>) => {
    if (lockedUntilMs && lockedUntilMs > Date.now()) {
      setFormError(
        `Demasiados intentos fallidos. Espera ${Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 1000))}s antes de continuar.`
      );
      return;
    }
    setFormError(null);
    setFormInfo(null);
    setSubmitting(true);
    try {
      await applyAuthPersistence(rememberSession);
      await providerFn();
      setFailedAttempts(0);
      setLockedUntilMs(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockedUntilMs && lockedUntilMs > Date.now()) {
      const waitSec = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      setFormError(`Demasiados intentos fallidos. Espera ${waitSec}s antes de intentar de nuevo.`);
      return;
    }
    setFormError(null);
    setFormInfo(null);
    setSubmitting(true);

    try {
      await applyAuthPersistence(rememberSession);
      if (method === 'email') {
        if (mode === 'login') {
          await signInWithEmail(email, password);
        } else {
          await signUpWithEmail(displayName, email, password);
        }
      } else {
        if (mode === 'login') {
          await signInWithPhone(phone, password);
        } else {
          await signUpWithPhone(displayName, phone, password);
        }
      }
      setFailedAttempts(0);
      setLockedUntilMs(null);
    } catch (err) {
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        setLockedUntilMs(Date.now() + LOCKOUT_SECONDS * 1000);
        setFormError(
          `Demasiados intentos fallidos. Acceso bloqueado temporalmente por ${LOCKOUT_SECONDS}s.`
        );
      } else {
        setFormError(err instanceof Error ? err.message : 'No se pudo completar el acceso.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setFormError(null);
    setFormInfo(null);
    if (!email.trim()) {
      setFormError('Escribe tu correo electrónico arriba para enviarte el enlace de recuperación.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordReset(email);
      setFormInfo(`Te enviamos un enlace de recuperación a ${email.trim().toLowerCase()}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo enviar el correo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      aria-label="Iniciar sesión en SelloClub"
      className="style-nova relative grid min-h-svh w-full grid-cols-1 bg-[#0E0E0E] text-white glass-iris-glow motion-reduce:**:animate-none motion-reduce:**:transition-none lg:grid-cols-2 lg:p-3 overflow-x-hidden"
    >
      {/* Left Auth Column */}
      <section className="relative flex flex-col justify-between px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-white text-[#0E0E0E] shrink-0">
              <Stamp className="size-4" />
            </div>
            <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap">
              SelloClub
            </span>
          </div>
          <PWAInstallButton />
        </div>

        <div ref={leftColRef} className="mx-auto flex w-full max-w-sm flex-col gap-5 my-auto py-8">
          <div data-iris-animate className="flex flex-col items-center gap-3 text-center">
            <GlassIrisOrb size="sm" />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl text-white">
                {mode === 'login' ? 'Inicia sesión en tu cuenta' : 'Crea tu cuenta de Negocio'}
              </h1>
              <p className="text-sm text-[#8C8C8C] mt-1">
                {mode === 'login'
                  ? 'Ingresa tus credenciales o continúa con Google / Apple.'
                  : 'Comienza con un periodo de prueba gratuito de 7 días.'}
              </p>
            </div>
          </div>

          {/* Mode Toggle */}
          <div
            data-iris-animate
            className="grid grid-cols-2 rounded-lg border border-white/[0.08] bg-[#151515] p-1"
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setFormError(null);
                setFormInfo(null);
              }}
              className={
                mode === 'login'
                  ? 'rounded-md bg-[#1D1D1D] py-1.5 text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap'
                  : 'rounded-md py-1.5 text-xs font-medium text-[#8C8C8C] hover:text-white transition-colors cursor-pointer whitespace-nowrap'
              }
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setFormError(null);
                setFormInfo(null);
              }}
              className={
                mode === 'register'
                  ? 'rounded-md bg-[#1D1D1D] py-1.5 text-xs font-semibold text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap'
                  : 'rounded-md py-1.5 text-xs font-medium text-[#8C8C8C] hover:text-white transition-colors cursor-pointer whitespace-nowrap'
              }
            >
              Crear cuenta Negocio
            </button>
          </div>

          {/* Credential Method Switch (Email / Phone) */}
          <div data-iris-animate className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMethod('email');
                setFormError(null);
              }}
              className={
                method === 'email'
                  ? 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2F6BFF]/70 bg-[#2F6BFF]/12 px-3 py-2 text-xs font-medium text-white transition-colors cursor-pointer'
                  : 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#151515] px-3 py-2 text-xs font-medium text-[#8C8C8C] hover:text-white transition-colors cursor-pointer'
              }
            >
              <Mail className="size-3.5 shrink-0" />
              <span>Correo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('phone');
                setFormError(null);
              }}
              className={
                method === 'phone'
                  ? 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2F6BFF]/70 bg-[#2F6BFF]/12 px-3 py-2 text-xs font-medium text-white transition-colors cursor-pointer'
                  : 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#151515] px-3 py-2 text-xs font-medium text-[#8C8C8C] hover:text-white transition-colors cursor-pointer'
              }
            >
              <Phone className="size-3.5 shrink-0" />
              <span>Número celular</span>
            </button>
          </div>

          <form
            data-iris-animate
            onSubmit={(e) => void handleCredentialsSubmit(e)}
            className="flex flex-col gap-5"
          >
            <FieldGroup className="gap-3">
              {mode === 'register' && (
                <Field>
                  <FieldLabel htmlFor={`${id}-name`}>Nombre del negocio o responsable</FieldLabel>
                  <Input
                    id={`${id}-name`}
                    type="text"
                    placeholder="Ej. Café Bruma"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    disabled={submitting}
                  />
                </Field>
              )}

              {method === 'email' ? (
                <Field>
                  <FieldLabel htmlFor={`${id}-email`}>Correo electrónico</FieldLabel>
                  <Input
                    id={`${id}-email`}
                    type="email"
                    autoComplete="email"
                    placeholder="contacto@tunegocio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={submitting}
                  />
                </Field>
              ) : (
                <Field>
                  <FieldLabel htmlFor={`${id}-phone`}>Número celular</FieldLabel>
                  <Input
                    id={`${id}-phone`}
                    type="tel"
                    autoComplete="tel"
                    placeholder="+57 310 456 7890"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    disabled={submitting}
                    className="font-mono-tabular"
                  />
                </Field>
              )}

              <Field>
                <div className="flex items-center justify-between">
                  <FieldLabel htmlFor={`${id}-password`}>Contraseña</FieldLabel>
                  {mode === 'login' && method === 'email' && (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto p-0 text-xs"
                      onClick={() => void handleForgotPassword()}
                      disabled={submitting}
                    >
                      ¿Olvidaste tu contraseña?
                    </Button>
                  )}
                </div>
                <InputGroup>
                  <InputGroupInput
                    id={`${id}-password`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder="••••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    disabled={submitting}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      type="button"
                      onClick={() => setShowPassword((show) => !show)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? (
                        <EyeOffIcon aria-hidden="true" />
                      ) : (
                        <EyeIcon aria-hidden="true" />
                      )}
                    </InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </Field>

              <div className="flex items-center gap-2 pt-0.5">
                <Checkbox
                  id={`${id}-remember`}
                  checked={rememberSession}
                  onCheckedChange={(checked) => setRememberSession(Boolean(checked))}
                />
                <FieldLabel htmlFor={`${id}-remember`} className="text-xs text-[#8C8C8C] cursor-pointer">
                  Mantener sesión iniciada
                </FieldLabel>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-indigo-400/30 bg-[#1D1D29] px-3 py-2.5 text-xs text-indigo-200"
                >
                  <AlertCircle className="size-4 shrink-0 mt-0.5 text-[#7AA2FF]" />
                  <span>{formError}</span>
                </div>
              )}

              {formInfo && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-[#2F6BFF]/35 bg-[#151A2C] px-3 py-2.5 text-xs text-[#C7D7FF]"
                >
                  <CheckCircle2 className="size-4 shrink-0 mt-0.5 text-[#2F6BFF]" />
                  <span>{formInfo}</span>
                </div>
              )}

              <FancyButton
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting || lockRemainingSec > 0}
              >
                {lockRemainingSec > 0
                  ? `Espera ${lockRemainingSec}s...`
                  : submitting
                    ? 'Procesando...'
                    : mode === 'login'
                      ? 'Iniciar sesión'
                      : 'Registrar cuenta de Negocio'}
              </FancyButton>
            </FieldGroup>
          </form>

          <div
            data-iris-animate
            className="relative text-center text-[11px] tracking-wider text-[#6E6E6E] uppercase before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-white/[0.08] before:content-['']"
          >
            <span className="relative bg-[#0E0E0E] px-2.5">o continúa con</span>
          </div>

          <div data-iris-animate className="flex flex-col gap-2.5 *:w-full *:[&>svg]:size-4">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={submitting}
              onClick={() => void handleOAuth(signInWithGoogle)}
            >
              <Icons.Google aria-hidden="true" />
              Continuar con Google
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={submitting}
              onClick={() => void handleOAuth(signInWithApple)}
            >
              <Icons.Apple aria-hidden="true" />
              Continuar con Apple / iCloud
            </Button>
          </div>

          <div
            data-iris-animate
            className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs text-[#8C8C8C]"
          >
            <span>
              {mode === 'login' ? '¿Aún no tienes cuenta de negocio?' : '¿Ya tienes una cuenta?'}
            </span>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-xs"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setFormError(null);
                setFormInfo(null);
              }}
            >
              {mode === 'login' ? 'Regístrate ahora' : 'Inicia sesión'}
            </Button>
          </div>

          {walletCards.length > 0 && (
            <div data-iris-animate className="text-center pt-1">
              <button
                type="button"
                onClick={openLocalWalletMode}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#7AA2FF] hover:text-white underline-offset-4 hover:underline cursor-pointer"
              >
                <Wallet className="size-3.5" />
                <span>Abrir {walletCards.length} tarjeta(s) guardada(s) en este dispositivo</span>
              </button>
            </div>
          )}
        </div>

        <div className="mx-auto max-w-sm w-full space-y-1.5 text-[11px] text-[#6E6E6E] pt-4 border-t border-white/[0.06]">
          <p className="flex items-center gap-1.5">
            <Store className="size-3.5 text-[#2F6BFF] shrink-0" />
            <span>Cuentas nuevas se crean como Negocio (prueba 7 días).</span>
          </p>
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-[#5A4CF5] shrink-0" />
            <span>Clientes escanean tu QR y guardan su tarjeta sin crear cuenta.</span>
          </p>
        </div>
      </section>

      {/* Right Glass Iris Hero Showcase */}
      <div
        ref={rightCardRef}
        className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.08] bg-[#151515] p-10 lg:p-12 max-lg:hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(65%_45%_at_50%_18%,rgba(64,110,255,0.38)_0%,rgba(90,76,245,0.18)_45%,transparent_80%)]"
        />

        <div className="relative z-10 flex items-center justify-between text-xs text-[#8C8C8C]">
          <span>Fidelización Digital PWA</span>
          <span className="font-mono-tabular text-[#7AA2FF]">iOS · Android Wallet</span>
        </div>

        <div className="relative z-10 my-auto flex flex-col items-center text-center py-6">
          <GlassIrisOrb size="lg" />
          <p className="mt-4 text-xs font-medium uppercase tracking-widest text-[#7AA2FF]">
            Sellos inteligentes en segundos
          </p>
          <h2 className="mt-2 max-w-md text-2xl font-semibold tracking-tight text-balance text-white">
            Convierte visitas ocasionales en clientes frecuentes sin fricción.
          </h2>
        </div>

        <div className="relative z-10 flex flex-col gap-5 rounded-2xl border border-white/[0.08] bg-[#0E0E0E]/65 backdrop-blur-md p-6">
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((rating) => (
              <StarIcon
                aria-hidden="true"
                key={rating}
                className="size-4 fill-[#2F6BFF] text-[#2F6BFF]"
              />
            ))}
          </div>
          <p className="text-base leading-relaxed text-white/95">
            &ldquo;Activar las tarjetas digitales con SelloClub fue la{' '}
            <span className="font-medium text-[#7AA2FF]">mejor decisión</span> para nuestra
            cafetería. En 5 minutos lanzamos nuestro QR y duplicamos las visitas repetidas.&rdquo;
          </p>
          <div className="flex items-center gap-3">
            <Avatar className="size-10">
              <AvatarImage
                src="/src/assets/images/founder_portrait_1795453053393.jpg"
                alt="Sofía Mendoza"
              />
              <AvatarFallback>SM</AvatarFallback>
            </Avatar>
            <div>
              <p className="text-sm font-semibold text-white">Sofía Mendoza</p>
              <p className="text-xs text-[#8C8C8C]">Directora · Café Bruma Tostadores</p>
            </div>
          </div>
        </div>
      </div>

      <OfflineIndicator />
    </main>
  );
}

export default SignIn;
