import { useId } from 'react'
import { PAGE_SIZES } from '../lists/listAddress'
import { lastPageOf, pagePlaces } from '../lists/pages'

interface PaginationProps {
  /** A partir de 1. */
  page: number
  size: number
  total: number
  onPageChange: (page: number) => void
  onSizeChange: (size: number) => void
}

/** A única paginação do site (AD-35). Sem nenhum item na lista, não aparece. */
export function Pagination({ page, size, total, onPageChange, onSizeChange }: PaginationProps) {
  if (total === 0) return null
  const last = lastPageOf(total, size)
  return (
    <nav className="pagination" aria-label="Paginação">
      <PageSizeField size={size} onSizeChange={onSizeChange} />
      <ul className="pagination-pages">
        <li>
          <button type="button" className="page-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            <Arrow path="m15 18-6-6 6-6" />
            Anterior
          </button>
        </li>
        {pagePlaces(page, last).map((place, index) =>
          place === 'gap' ? (
            <li key={`gap-${index}`} className="page-gap" aria-hidden="true">
              …
            </li>
          ) : (
            <li key={place}>
              <PageNumber page={place} isCurrent={place === page} onPageChange={onPageChange} />
            </li>
          ),
        )}
        <li>
          <button type="button" className="page-button" disabled={page >= last} onClick={() => onPageChange(page + 1)}>
            Próxima
            <Arrow path="m9 18 6-6-6-6" />
          </button>
        </li>
      </ul>
    </nav>
  )
}

function PageSizeField({ size, onSizeChange }: Pick<PaginationProps, 'size' | 'onSizeChange'>) {
  const id = useId()
  return (
    <div className="page-size">
      <label htmlFor={id}>Itens por página</label>
      <select id={id} className="field-input" value={size} onChange={(event) => onSizeChange(Number(event.target.value))}>
        {PAGE_SIZES.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  )
}

interface PageNumberProps extends Pick<PaginationProps, 'page' | 'onPageChange'> {
  isCurrent: boolean
}

function PageNumber({ page, isCurrent, onPageChange }: PageNumberProps) {
  return (
    <button
      type="button"
      className="page-button"
      aria-current={isCurrent ? 'page' : undefined}
      aria-label={isCurrent ? `Página ${page}, página atual` : `Página ${page}`}
      onClick={() => onPageChange(page)}
    >
      {page}
    </button>
  )
}

function Arrow({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
      <path d={path} />
    </svg>
  )
}
