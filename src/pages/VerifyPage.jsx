import { Link, useSearchParams } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle, EnvelopeSimple, WarningCircle } from '@phosphor-icons/react'
import { api } from '../lib/api'
import { AuthLayout } from '../components/auth/AuthLayout'
import { ResendVerificationForm } from '../components/auth/ResendVerificationForm'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'

export function VerifyPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''

  // Importante: no verificamos al montar. El POST solo sale cuando la persona
  // pulsa el botón, para que un prefetch o un escáner de correo no active la cuenta.
  const confirmMutation = useMutation({
    mutationFn: () => api.auth.confirmVerification(token),
    retry: false,
  })

  const success = confirmMutation.isSuccess
  const error = !token || confirmMutation.isError
  const alreadyVerified =
    success && /ya estaba verificada/i.test(String(confirmMutation.data || ''))

  return (
    <AuthLayout
      eyebrow="Verificación de cuenta"
      title={
        success
          ? alreadyVerified
            ? 'La cuenta ya estaba verificada'
            : 'Cuenta verificada'
          : error
            ? 'Enlace no válido'
            : 'Confirma tu cuenta'
      }
      description={
        success
          ? 'Ya puedes iniciar sesión.'
          : error
            ? 'El enlace puede haber caducado o haberse usado ya. Puedes pedir uno nuevo.'
            : 'Pulsa el botón para activar la cuenta. Abrir el enlace no la activa por sí solo.'
      }
      footer={
        <p className="text-sm text-ink-soft">
          <Link to="/acceso" className="font-semibold text-ink hover:opacity-65">
            Ir al acceso
          </Link>
        </p>
      }
    >
      <div
        className={`rounded-2xl border p-6 ${
          success
            ? 'border-ink/8 bg-paper-100'
            : error
              ? 'border-[#e7c7c2] bg-[#fbefed]'
              : 'border-ink/8 bg-paper-100'
        }`}
      >
        {!token ? (
          <div>
            <span className="grid size-12 place-items-center rounded-full bg-white/70 text-[#934b43]">
              <EnvelopeSimple size={25} weight="duotone" aria-hidden="true" />
            </span>
            <p className="mt-5 text-lg font-semibold text-ink">Falta el enlace de verificación</p>
            <p className="mt-1.5 text-sm leading-6 text-ink-soft">
              Abre el enlace completo desde tu correo o pide uno nuevo con tu correo institucional.
            </p>
            <div className="mt-5">
              <ResendVerificationForm />
            </div>
          </div>
        ) : confirmMutation.isPending ? (
          <div className="flex items-center gap-4">
            <Spinner className="size-7" />
            <div>
              <p className="text-sm font-semibold text-ink">Verificando tu cuenta…</p>
              <p className="mt-1 text-xs text-ink-soft">No cierres esta página.</p>
            </div>
          </div>
        ) : success ? (
          <div>
            <span className="grid size-12 place-items-center rounded-full bg-white/75 text-aqua-700">
              <CheckCircle size={25} weight="duotone" aria-hidden="true" />
            </span>
            <p className="mt-5 text-lg font-semibold text-ink">
              {alreadyVerified ? 'Tu cuenta ya estaba verificada' : 'Cuenta verificada'}
            </p>
            <p className="mt-1.5 text-sm leading-6 text-ink-soft">
              Ya puedes iniciar sesión con tu alias y contraseña.
            </p>
            <Button to="/acceso" className="mt-5 w-full">
              Entrar en Gradox
            </Button>
          </div>
        ) : confirmMutation.isError ? (
          <div>
            <span className="grid size-12 place-items-center rounded-full bg-white/70 text-[#934b43]">
              <WarningCircle size={25} weight="duotone" aria-hidden="true" />
            </span>
            <p className="mt-5 text-lg font-semibold text-ink">
              No pudimos verificar el enlace
            </p>
            <p className="mt-1.5 text-sm leading-6 text-ink-soft">
              {confirmMutation.error?.message ||
                'El enlace puede haber caducado o haberse usado ya.'}
            </p>
            <div className="mt-5">
              <ResendVerificationForm description="Pide un correo nuevo con tu correo institucional." />
            </div>
          </div>
        ) : (
          <div>
            <span className="grid size-12 place-items-center rounded-full bg-white/75 text-aqua-700">
              <EnvelopeSimple size={25} weight="duotone" aria-hidden="true" />
            </span>
            <p className="mt-5 text-lg font-semibold text-ink">Confirma que quieres activar tu cuenta</p>
            <p className="mt-1.5 text-sm leading-6 text-ink-soft">
              Este paso evita que un proveedor de correo active la cuenta por ti al previsualizar
              el mensaje. El enlace es válido durante 24 horas.
            </p>
            <Button
              onClick={() => confirmMutation.mutate()}
              loading={confirmMutation.isPending}
              className="mt-5 w-full"
            >
              Verificar mi cuenta
            </Button>
            <p className="mt-3 text-center text-[0.62rem] leading-5 text-ink-faint">
              ¿El enlace no funciona? Pide uno nuevo desde la pantalla de acceso.
            </p>
          </div>
        )}
      </div>
    </AuthLayout>
  )
}
