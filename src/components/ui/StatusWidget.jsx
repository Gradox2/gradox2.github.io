import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Pulse } from '@phosphor-icons/react'
import { api } from '../../lib/api'

/**
 * Estado de la plataforma según el monitor externo (GET /stats/uptime).
 *
 * Es un adorno progresivo: si el endpoint no existe todavía, el monitor no
 * responde o no hay datos (UNKNOWN), no se pinta nada. Solo aparece cuando hay
 * una respuesta real con datos.
 */
const STATUS_META = {
  UP: { label: 'Operativo', dot: 'bg-aqua-800' },
  DEGRADED: { label: 'Con avisos', dot: 'bg-[#c29a4a]' },
  DOWN: { label: 'Con incidencias', dot: 'bg-[#934b43]' },
}

const barColor = (point) => {
  if (!point.total) return 'bg-aqua-200'
  if (point.ok >= point.total) return 'bg-aqua-500'
  if (point.ok > 0) return 'bg-[#c29a4a]'
  return 'bg-[#934b43]'
}

const formatPercent = (fraction) =>
  `${(Number(fraction || 0) * 100).toLocaleString('es-ES', {
    maximumFractionDigits: 1,
  })}%`

export function StatusWidget() {
  const statusQuery = useQuery({
    queryKey: ['uptime'],
    queryFn: ({ signal }) => api.stats.uptime(signal),
    staleTime: 10 * 60_000,
    retry: 0,
  })

  const data = statusQuery.data
  if (!data || !STATUS_META[data.status]) return null

  const meta = STATUS_META[data.status]
  const points = Array.isArray(data.series24h) ? data.series24h : []
  const summary = [
    data.uptime24h != null && `Disponibilidad 24 h: ${formatPercent(data.uptime24h)}`,
    data.latencyP90Ms != null && `Latencia p90: ${data.latencyP90Ms} ms`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span
        className={`inline-block size-2 rounded-full ${meta.dot}`}
        title={data.status === 'UP' ? 'Todos los pings de las últimas 24 h respondieron' : summary || data.status}
      />
      <span className="font-semibold text-ink-soft">{meta.label}</span>

      {points.length > 0 && (
        <span
          className="flex items-end gap-[1px]"
          role="img"
          aria-label={`Disponibilidad de las últimas 24 horas en ${points.length} intervalos`}
          title={summary || 'Últimas 24 horas'}
        >
          {points.map((point, index) => (
            <span
              key={point.t ?? index}
              className={`h-3 w-[2px] rounded-[1px] ${barColor(point)}`}
            />
          ))}
        </span>
      )}

      <a
        href={data.statusPageUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-0.5 transition-colors hover:text-ink"
      >
        <Pulse size={14} weight="regular" aria-hidden="true" />
        <span className="underline decoration-ink/20 underline-offset-4">Estado</span>
        <ArrowUpRight size={11} weight="bold" aria-hidden="true" />
      </a>
    </div>
  )
}
