import { type RefObject, type SyntheticEvent, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import {
  ALREADY_CHANGED,
  type ChosenRole,
  describeChange,
  describePasswordRefusal,
  describeRoleFailure,
  describeSaved,
  EMPTY_PASSWORD,
  involvesAdministrator,
  isAlreadyChanged,
  isLastAdministrator,
  ROLE_OPTIONS,
} from '../accounts/roleChange'
import { useRoleNotice } from '../accounts/RoleNoticeProvider'
import { useSession } from '../accounts/SessionProvider'
import { useAccountRole } from '../accounts/useAccountRole'
import { usePasswordVisibility } from '../accounts/usePasswordVisibility'
import { describeTooManyAttempts } from '../accounts/waitTime'
import { type AccountRole, changeRole } from '../api/accounts'
import { ApiFailure } from '../api/client'
import { AdministratorPage, type CheckRefusal } from '../components/AdministratorPage'
import { FocusedMessage } from '../components/FocusedMessage'
import { PasswordField } from '../components/PasswordField'
import { SubmitButton } from '../components/SubmitButton'
import { useIsOnScreen } from '../components/useIsOnScreen'

const PASSWORD_FIELD = 'password'

// Sempre o mesmo elemento: FocusedMessage leva o foco a cada texto novo.
const ONLY_ADMINISTRATOR = (
  <>
    <strong>Não dá para fazer esta mudança.</strong> Esta é a única conta com o papel de Administrador. Dê o papel a
    outra pessoa antes de tirar o desta.
  </>
)

/** A lista no ponto em que estava: o endereço desta tela leva os mesmos parâmetros. */
const useListPath = () => `/administracao/usuarios${useLocation().search}`

export function ChangeRole() {
  const { accountId = '' } = useParams()
  const { clearNotice } = useRoleNotice()
  useEffect(clearNotice, [clearNotice])
  const { session } = useSession()
  /** A própria conta, quando a pessoa tirou dela o papel de Administrador nesta tela. */
  const [leftAccount, setLeftAccount] = useState<string>()
  // Antes de AdministratorPage, que diria "não encontrada". Ao recarregar, é ela quem responde.
  if (leftAccount === accountId && session.status === 'open' && !session.administrator) return <AdministrationLeft />
  // O título da aba não leva o nome da pessoa. Outra conta no endereço é outra tela.
  return (
    <AdministratorPage key={accountId} title="Mudar papel" trail={<BackToUsers />}>
      {(checkRefusal) => (
        <AccountToChange
          accountId={accountId}
          checkRefusal={checkRefusal}
          onLeave={() => setLeftAccount(accountId)}
        />
      )}
    </AdministratorPage>
  )
}

/** Depois de tirar o próprio papel. O endereço não muda, então a própria tela leva o foco ao título. */
function AdministrationLeft() {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  return (
    <>
      <title>Você não tem mais o papel de Administrador | Jandaira</title>
      <h1 ref={title} tabIndex={-1}>
        Você não tem mais o papel de Administrador
      </h1>
      <p>A Administração não abre mais nesta conta. Agora você pode escrever aulas.</p>
      <Link className="change-role-link" to="/minhas-aulas">
        Ir para Minhas aulas
      </Link>
    </>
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
  /** A pessoa tirou o próprio papel, e a Administração fechou para ela. */
  onLeave: () => void
}

function AccountToChange({ accountId, checkRefusal, onLeave }: AccountToChangeProps) {
  const { account, isUpToDate, failure, readAgain } = useAccountRole(accountId, checkRefusal)
  const [hasConflict, setHasConflict] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  const { session } = useSession()
  const isOwnAccount = session.status === 'open' && session.accountId === accountId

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
      {account && <AccountDetails account={account} isOwnAccount={isOwnAccount} />}
      {account && !account.emailConfirmed && <p>Ainda não confirmou o e-mail, então não pode ter papel.</p>}
      {account?.emailConfirmed && (
        <RoleForm
          account={account}
          isOwnAccount={isOwnAccount}
          isUpToDate={isUpToDate}
          onLeave={onLeave}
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

function AccountDetails({ account, isOwnAccount }: { account: AccountRole; isOwnAccount: boolean }) {
  return (
    <dl className="account-details">
      <div>
        <dt>Nome:</dt>{' '}
        <dd>
          {account.name}
          {isOwnAccount && ' (você)'}
        </dd>
      </div>
      <div>
        <dt>E-mail:</dt> <dd>{account.email}</dd>
      </div>
    </dl>
  )
}

interface RoleFormProps {
  account: AccountRole
  isOwnAccount: boolean
  isUpToDate: boolean
  checkRefusal: CheckRefusal
  onSend: () => void
  onConflict: () => void
  onLeave: () => void
}

function RoleForm({ account, isOwnAccount, isUpToDate, ...handlers }: RoleFormProps) {
  const form = useRef<HTMLFormElement>(null)
  const saving = useRoleSaving(account, form, handlers)
  const { chosen, choose, password, setPassword } = useRoleChoice(account, saving)
  const visibility = usePasswordVisibility()
  const step = { before: account.role, after: chosen }
  // Com o papel atual escolhido, ou enquanto não se sabe qual ele é, não há o que salvar.
  const isChanging = isUpToDate && chosen !== account.role
  const isRefused = isChanging && saving.isOnlyAdministrator
  const change = isChanging && !isRefused ? describeChange(step, isOwnAccount) : undefined
  const needsPassword = involvesAdministrator(step)

  function submit(event: SyntheticEvent) {
    event.preventDefault()
    // Enter em uma opção envia o formulário mesmo sem botão.
    if (!change) return
    visibility.hideNow()
    void saving.save(chosen, needsPassword ? password : undefined)
  }

  return (
    <form ref={form} className="form" noValidate onSubmit={submit}>
      <RoleOptions chosen={chosen} current={isUpToDate ? account.role : undefined} onChoose={choose} />
      {change && <RoleEffects effects={change.effects} />}
      {change && needsPassword && (
        <RolePassword value={password} error={saving.refusals.password} onChange={setPassword} visibility={visibility} />
      )}
      <RoleRefusals refusals={saving.refusals} isOnlyAdministrator={isRefused} canSave={change !== undefined} />
      {change && <SubmitButton isWaiting={saving.isSaving}>{change.action}</SubmitButton>}
    </form>
  )
}

/** A opção escolhida e a senha. Trocar de opção apaga a senha e os erros. */
function useRoleChoice(account: AccountRole, saving: ReturnType<typeof useRoleSaving>) {
  const [chosen, setChosen] = useState(account.role)
  const [password, setPassword] = useState('')

  function choose(role: ChosenRole) {
    // A resposta que vai chegar é da opção enviada. As opções não ficam desativadas, o que tiraria o foco delas.
    if (saving.isSaving) return
    setChosen(role)
    setPassword('')
    saving.forgetRefusals(role === account.role)
  }

  function changePassword(value: string) {
    setPassword(value)
    saving.forgetPasswordError()
  }

  return { chosen, choose, password, setPassword: changePassword }
}

function RoleEffects({ effects }: { effects: string[] }) {
  return (
    <section>
      <h2>O que vai mudar na hora</h2>
      <ul>
        {effects.map((effect) => (
          <li key={effect}>{effect}</li>
        ))}
      </ul>
    </section>
  )
}

interface RolePasswordProps {
  value: string
  error?: string
  onChange: (value: string) => void
  visibility: ReturnType<typeof usePasswordVisibility>
}

function RolePassword({ visibility, ...field }: RolePasswordProps) {
  return (
    <PasswordField
      {...field}
      name={PASSWORD_FIELD}
      label="Confirme a sua senha de administrador"
      autoComplete="current-password"
      isVisible={visibility.isVisible}
      onToggleVisibility={visibility.toggle}
    />
  )
}

interface RoleRefusalsProps {
  refusals: Refusals
  isOnlyAdministrator: boolean
  canSave: boolean
}

function RoleRefusals({ refusals, isOnlyAdministrator, canSave }: RoleRefusalsProps) {
  return (
    <>
      {/* Existe desde o início: o leitor de tela só anuncia o que muda dentro dela. */}
      <div role="alert">
        {refusals.failure && <p className="error-text">{refusals.failure}</p>}
        {isOnlyAdministrator && !refusals.isLast && (
          <div className="notice">
            <p>{ONLY_ADMINISTRATOR}</p>
          </div>
        )}
      </div>
      {/* As duas recebem o foco, e o leitor de tela as lê por isso. Na região viva, elas seriam lidas duas vezes. */}
      {isOnlyAdministrator && refusals.isLast && (
        <div className="notice">
          <FocusedMessage>{ONLY_ADMINISTRATOR}</FocusedMessage>
        </div>
      )}
      {canSave && refusals.wait && (
        <div className="error-text">
          <FocusedMessage>{refusals.wait}</FocusedMessage>
        </div>
      )}
    </>
  )
}

interface Refusals {
  /** Por que o pedido não chegou à Jandaira. */
  failure?: string
  password?: string
  wait?: string
  /** A API acabou de dizer, ao salvar, que esta é a única conta de administrador. */
  isLast?: boolean
}

type SavingHandlers = Pick<RoleFormProps, 'checkRefusal' | 'onSend' | 'onConflict' | 'onLeave'>

function useRoleSaving(account: AccountRole, form: RefObject<HTMLFormElement | null>, handlers: SavingHandlers) {
  const { checkRefusal, onSend, onConflict } = handlers
  const [isSaving, setIsSaving] = useState(false)
  const [refusals, setRefusals] = useState<Refusals>({})
  /** A leitura que a API desmentiu: até ler a conta de novo, ela é a única de administrador. */
  const [refusedReading, setRefusedReading] = useState<AccountRole>()
  // O estado só muda no próximo desenho da tela; dois toques rápidos passariam por ele e contariam dois erros.
  const saving = useRef(false)
  const finish = useFinish(account, handlers.onLeave)

  function showPasswordErrorAndFocus(password: string) {
    // O erro precisa estar na tela antes do foco, para o leitor de tela lê-lo junto com o campo.
    flushSync(() => setRefusals({ password }))
    const input = form.current?.elements.namedItem(PASSWORD_FIELD)
    if (input instanceof HTMLElement) input.focus()
  }

  async function showRefusal(failed: unknown) {
    if (isAlreadyChanged(failed)) return onConflict()
    if (isLastAdministrator(failed)) {
      setRefusedReading(account)
      return setRefusals({ isLast: true })
    }
    const passwordRefusal = describePasswordRefusal(failed)
    if (passwordRefusal) return showPasswordErrorAndFocus(passwordRefusal)
    if (failed instanceof ApiFailure && failed.reason === 'limited') {
      return setRefusals({ wait: describeTooManyAttempts(failed.waitInSeconds) })
    }
    await checkRefusal(failed)
    setRefusals({ failure: describeRoleFailure(failed) })
  }

  /** [password] só vem quando a mudança a pede. */
  async function save(role: ChosenRole, password?: string) {
    if (saving.current) return
    setRefusals({})
    onSend()
    if (password === '') return showPasswordErrorAndFocus(EMPTY_PASSWORD)
    saving.current = true
    setIsSaving(true)
    try {
      const request = { role, lastRoleChange: account.lastRoleChange }
      finish(await changeRole(account.id, password === undefined ? request : { ...request, password }))
    } catch (failed) {
      await showRefusal(failed)
    } finally {
      saving.current = false
      setIsSaving(false)
    }
  }

  return {
    isSaving,
    refusals,
    isOnlyAdministrator: account.onlyAdministrator || refusedReading === account,
    save,
    /** A recusa que recebeu o foco fica entre as opções recusadas. Depois do papel atual, ela volta sem tirar o foco. */
    forgetRefusals: (isCurrentRole: boolean) => setRefusals(({ isLast }) => (isCurrentRole ? {} : { isLast })),
    forgetPasswordError: () => setRefusals((current) => ({ ...current, password: undefined })),
  }
}

/** Para onde a pessoa vai depois de salvar. */
function useFinish(account: AccountRole, onLeave: () => void) {
  const { showNotice } = useRoleNotice()
  const { session, loseAdministration } = useSession()
  const navigate = useNavigate()
  const listPath = useListPath()
  const isOnScreen = useIsOnScreen()

  return (changed: AccountRole) => {
    const step = { before: account.role, after: changed.role }
    const isOwnAccount = session.status === 'open' && session.accountId === account.id
    if (isOwnAccount && step.before === 'ADMINISTRATOR' && step.after !== 'ADMINISTRATOR') {
      // Mesmo fora desta tela: senão, o cabeçalho manteria "Administração".
      loseAdministration(account.id)
      if (isOnScreen.current) onLeave()
      return
    }
    if (!isOnScreen.current) return
    const request = { role: step.before, lastRoleChange: changed.lastRoleChange }
    const undo = involvesAdministrator(step) ? undefined : { accountId: account.id, request }
    showNotice({ text: describeSaved(changed, step.before), undo })
    // No lugar desta tela: voltar não traz de volta o que já foi salvo.
    void navigate(listPath, { replace: true })
  }
}

interface RoleOptionsProps {
  chosen: ChosenRole
  /** Indefinido enquanto não se sabe o papel atual. */
  current: ChosenRole | undefined
  onChoose: (role: ChosenRole) => void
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
