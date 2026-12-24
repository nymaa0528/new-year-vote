import { useCallback } from 'react'
import { useConfirm } from './ConfirmDialog'

type Person = { name: string; table?: number | null }

/** Нэрээ буруу сонговол буцаах боломжгүй тул илгээхийн өмнө асууна */
export function useConfirmPerson() {
  const { ask: confirm, dialog } = useConfirm()
  const ask = useCallback(({ name, table }: Person) => confirm({
    lead: 'Та мөн үү?',
    title: name,
    detail: table && <p className="ticket-table">Таны ширээ <b>{table}</b></p>,
    warning: 'Баталсны дараа нэрээ солих боломжгүй.',
    yes: 'Тийм, би мөн',
    no: 'Үгүй, буцах',
  }), [confirm])
  return { ask, dialog }
}
