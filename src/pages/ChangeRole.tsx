import { type SyntheticEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import {
  ALREADY_CHANGED,
  describeChange,
  describeRoleFailure,
  describeSaved,
  isAlreadyChanged,
  type ReviewerRole,
  ROLE_OPTIONS,
} from '../accounts/roleChange'
import { useRoleNotice } from '../accounts/RoleNoticeProvider'
import { useAccountRole } from '../accounts/useAccountRole'
import { type AccountRole, changeRole } from '../api/accounts'
import { AdministratorPage, type CheckRefusal } from '../components/AdministratorPage'
import { FocusedMessage } from '../components/FocusedMessage'
import { SubmitButton } from '../components/SubmitButton'
import { useIsOnScreen } from '../components/useIsOnScreen'

/** A lista no ponto em que estava: o endereço desta tela leva os mesmos parâmetros. */
const useListPath = () => `/administracao/usuarios${useLocation().search}`

export function ChangeRole() {
  const { accountId = '' } = useParams()
  const { clearNotice } = useRoleNotice()
  useEffect(clearNotice, [clearNotice])
  // O título da aba não leva o nome da pessoa. Outra conta no endereço é outra tela.
  return (
    <AdministratorPage key={accountId} title="Mudar papel" trail={<BackToUsers />}>
      {(checkRefusal) => <AccountToChange accountId={accountId} checkRefusal={checkRefusal} />}
    </AdministratorPage>
  )
}

function BackToUsers() {
  return (
    <p className="trail">
      <Link to={useListPath()}>Voltar para Usuários</Link>
    </p>
  )
}

interface AccountToChangeProps {
  accountId: string
  checkRefusal: CheckRefusal
}

function AccountToChange({ accountId, checkRefusal }: AccountToChangeProps) {
  const { account, isUpToDate, failure, readAgain } = useAccountRole(accountId, checkRefusal)
  const [hasConflict, setHasConflict] = useState(false)
  const content = useRef<HTMLDivElement>(null)

  function tryAgain() {
    readAgain()
    // O botão some com o aviso, e o foco cairia fora da tela.
    content.current?.focus()
  }

  return (
    <div ref={content} tabIndex={-1} className="change-role">
      {hasConflict && (
        <div className="notice">
          <FocusedMessage>{ALREADY_CHANGED}</FocusedMessage>
        </div>
      )}
      <p role="status">{!account && !failure && 'Abrindo…'}</p>
      <div role="alert">
        {failure && (
          <div className="notice">
            <p>{describeRoleFailure(failure)}</p>
            <button type="button" className="button button-secondary" onClick={tryAgain}>
              Tentar de novo
            </button>
          </div>
        )}
      </div>
      {account && <AccountDetails account={account} />}
      {account && !account.emailConfirmed && <p>Ainda não confirmou o e-mail, então não pode ter papel.</p>}
      {account?.emailConfirmed && (
        <RoleForm
          account={account}
          isUpToDate={isUpToDate}
          checkRefusal={checkRefusal}
          onSend={() => setHasConflict(false)}
          onConflict={() => {
            setHasConflict(true)
            readAgain()
          }}
        />
      )}
    </div>
  )
}

function AccountDetails({ account }: { account: AccountRole }) {
  return (
    <dl className="account-details">
      <div>
        <dt>Nome:</dt> <dd>{account.name}</dd>
      </div>
      <div>
        <dt>E-mail:</dt> <dd>{account.email}</dd>
      </div>
    </dl>
  )
}

interface RoleFormProps {
  account: AccountRole
  isUpToDate: boolean
  checkRefusal: CheckRefusal
  onSend: () => void
  onConflict: () => void
}

function RoleForm({ account, isUpToDate, ...handlers }: RoleFormProps) {
  const [chosen, setChosen] = useState(account.role)
  const { isSaving, failure, save, forgetFailure } = useRoleSaving(account, handlers)
  // Com o papel atual escolhido, ou enquanto não se sabe qual ele é, não há o que salvar.
  const change = isUpToDate && chosen !== account.role ? describeChange(chosen) : undefined

  function submit(event: SyntheticEvent) {
    event.preventDefault()
    // Enter em uma opção envia o formulário mesmo sem botão.
    if (change && !isSaving) void save(chosen)
  }

  return (
    <form className="form" onSubmit={submit}>
      <RoleOptions
        chosen={chosen}
        current={isUpToDate ? account.role : undefined}
        onChoose={(role) => {
          setChosen(role)
          forgetFailure()
        }}
      />
      {change && (
        <section>
          <h2>O que vai mudar na hora</h2>
          <ul>
            {change.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ul>
        </section>
      )}
      {/* Existe desde o início: o leitor de tela só anuncia o que muda dentro dela. */}
      <div role="alert">{failure && <p className="error-text">{failure}</p>}</div>
      {change && <SubmitButton isWaiting={isSaving}>{change.action}</SubmitButton>}
    </form>
  )
}

function useRoleSaving(account: AccountRole, handlers: Omit<RoleFormProps, 'account' | 'isUpToDate'>) {
  const { checkRefusal, onSend, onConflict } = handlers
  const { showNotice } = useRoleNotice()
  const navigate = useNavigate()
  const listPath = useListPath()
  const isOnScreen = useIsOnScreen()
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<string>()

  async function save(role: ReviewerRole) {
    setIsSaving(true)
    setFailure(undefined)
    onSend()
    try {
      const { id, role: previous, lastRoleChange } = account
      const changed = await changeRole(id, { role, lastRoleChange })
      if (!isOnScreen.current) return
      const request = { role: previous, lastRoleChange: changed.lastRoleChange }
      showNotice({ text: describeSaved(changed), undo: { accountId: id, request } })
      // No lugar desta tela: voltar não traz de volta o que já foi salvo.
      void navigate(listPath, { replace: true })
    } catch (failed) {
      if (isAlreadyChanged(failed)) return onConflict()
      await checkRefusal(failed)
      setFailure(describeRoleFailure(failed))
    } finally {
      setIsSaving(false)
    }
  }

  return { isSaving, failure, save, forgetFailure: () => setFailure(undefined) }
}

interface RoleOptionsProps {
  chosen: ReviewerRole
  /** Indefinido enquanto não se sabe o papel atual. */
  current: ReviewerRole | undefined
  onChoose: (role: ReviewerRole) => void
}

function RoleOptions({ chosen, current, onChoose }: RoleOptionsProps) {
  return (
    <fieldset className="role-options">
      <legend>Qual é o papel desta conta?</legend>
      {ROLE_OPTIONS.map(({ role, label, help }) => {
        const id = `papel-${role ?? 'nenhum'}`
        return (
          <div key={id} className="role-option">
            <input
              id={id}
              type="radio"
              name="papel"
              checked={chosen === role}
              aria-describedby={`${id}-ajuda`}
              onChange={() => onChoose(role)}
            />
            <label htmlFor={id}>
              <strong>
                {label}
                {current === role && ' (papel atual)'}
              </strong>
            </label>
            <p id={`${id}-ajuda`} className="field-help">
              {help}
            </p>
          </div>
        )
      })}
    </fieldset>
  )
}
