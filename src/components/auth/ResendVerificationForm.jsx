import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { PaperPlaneTilt } from '@phosphor-icons/react'
import { api } from '../../lib/api'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'

const validEmail = /^[A-Za-z0-9._%+-]+@rai\.usc\.(es|gal)$/

const FALLBACK_MESSAGE =
  'Si la cuenta existe y está pendiente de verificación, te enviamos un correo nuevo.'

export function ResendVerificationForm({
  defaultEmail = '',
  description = 'Introduce el correo con el que te registraste.',
  onSent,
}) {
  const [email, setEmail] = useState(defaultEmail)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('')

  const resendMutation = useMutation({
    mutationFn: () => api.auth.resendVerification(email.trim()),
    onSuccess: (message) => {
      setSent(typeof message === 'string' && message.trim() ? message : FALLBACK_MESSAGE)
      setError('')
      onSent?.()
    },
    onError: (requestError) => setError(requestError.message),
  })

  const submit = (event) => {
    event.preventDefault()
    setError('')
    setSent('')
    if (!validEmail.test(email.trim())) {
      setError('Usa un correo @rai.usc.es o @rai.usc.gal.')
      return
    }
    resendMutation.mutate()
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {sent && (
        <div className="rounded-2xl border border-ink/8 bg-paper-100 p-3.5">
          <p className="text-xs font-semibold text-ink">Solicitud enviada</p>
          <p className="mt-1 text-[0.68rem] leading-5 text-ink-soft">{sent}</p>
          <p className="mt-1.5 text-[0.62rem] leading-5 text-ink-faint">
            Revisa también la carpeta de spam. Por seguridad no revelamos si el correo está
            registrado.
          </p>
        </div>
      )}
      <p className="text-[0.68rem] leading-5 text-ink-soft">{description}</p>
      <Input
        label="Correo institucional"
        type="email"
        autoComplete="email"
        placeholder="nombre.apellido@rai.usc.es"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value)
          setError('')
          setSent('')
        }}
        error={error}
        required
      />
      <Button
        type="submit"
        variant="ghost"
        loading={resendMutation.isPending}
        icon={!resendMutation.isPending ? <PaperPlaneTilt size={15} weight="bold" /> : undefined}
        className="w-full"
      >
        Reenviar verificación
      </Button>
      <p className="text-[0.62rem] leading-5 text-ink-faint">
        Por seguridad, la respuesta es siempre la misma exista o no la cuenta.
      </p>
    </form>
  )
}
