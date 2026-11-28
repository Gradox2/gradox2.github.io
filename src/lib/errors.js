import { degreeErrorMessage } from './degree'

const RATE_LIMIT_MESSAGE =
  'Demasiados intentos. Espera unos minutos antes de volver a probar.'

export const isRateLimitError = (error) => error?.code === 'RATE_LIMIT_EXCEEDED'

export const isUnverifiedError = (error) =>
  error?.code === 'UNAUTHENTICATED_ACCESS' &&
  /no verificado/i.test(error?.message || '')

export const isDuplicateVoteError = (error) =>
  error?.code === 'ALREADY_EXIST_ERROR' || error?.code === 'DATA_INTEGRITY_ERROR'

export const loginErrorMessage = (error) => {
  if (isUnverifiedError(error)) {
    return 'Tu cuenta todavía no está verificada.'
  }
  if (isRateLimitError(error)) {
    return RATE_LIMIT_MESSAGE
  }
  if (error?.code === 'UNAUTHENTICATED_ACCESS' || error?.code === 'NOT_FOUND') {
    return 'Usuario o contraseña incorrectos.'
  }
  return error?.message || 'No se pudo iniciar sesión.'
}

export const voteErrorMessage = (error, { kind = 'proposal' } = {}) => {
  switch (error?.code) {
    case 'ALREADY_EXIST_ERROR':
    case 'DATA_INTEGRITY_ERROR':
      return kind === 'file'
        ? 'Ya habías puntuado este material. Hemos actualizado el recuento.'
        : 'Ya habías votado en esta propuesta. Hemos actualizado el recuento.'
    case 'PROPOSAL_CLOSED':
      return 'La votación ya se ha cerrado. No se pueden registrar más votos.'
    case 'INVALID_ROLE_OPERATION':
      return error?.message || 'Tu rol no permite participar en esta votación.'
    case 'RATE_LIMIT_EXCEEDED':
      return 'Has hecho demasiadas votaciones seguidas. Espera un momento y vuelve a intentarlo.'
    default:
      return degreeErrorMessage(error)
  }
}

export const downloadErrorMessage = (error) => {
  if (error?.code === 'DEGREE_SCOPE_FORBIDDEN') {
    return 'Este archivo pertenece a otro grado. Solo los estudiantes de ese grado pueden revisarlo.'
  }
  if (error?.code === 'NOT_FOUND') {
    return 'El archivo no existe, ya no está disponible o no tienes acceso a él.'
  }
  return degreeErrorMessage(error)
}

export { RATE_LIMIT_MESSAGE }
