import { useEffect } from 'react'
import { useStore } from '../../store/useStore'
import type { Ref } from '../../domain'

/**
 * What the control that opened a card becomes when the selection changes:
 * `take` the element in focus as the opener (a first pick, or one made from
 * outside the card), `keep` it (a pick made inside the card, such as its
 * truck), `return` the focus to it (cleared while the keyboard was in the
 * card, whose buttons are about to go), or `drop` it (cleared from elsewhere).
 */
export function openerStep(before: boolean, after: boolean, inCard: boolean): 'take' | 'keep' | 'return' | 'drop' {
  if (after) return before && inCard ? 'keep' : 'take'
  return inCard ? 'return' : 'drop'
}

/** The mark a row carries for what it selects, so the row drawn again for it can be found. */
export const pickKey = (ref: Ref) => `${ref.kind}:${ref.id}`

/**
 * Closing a card with the keyboard gives the focus back to what opened it (a
 * row of a list, the search field, the button of the menu it was picked in),
 * rather than dropping it on the page. `card` is where the cards are shown; a
 * row drawn again since (the phone's sheet shows the card in place of its
 * list) is found there by its `data-pick`.
 */
export function useReturnFocus(card: () => HTMLElement | null | undefined) {
  useEffect(() => {
    let opener: HTMLElement | null = null
    // The opener's own pick, to find it again where the list is drawn anew (a phone's sheet); the card may have
    // moved on through links meanwhile, so it is not the pick that was closed.
    let openerPick: string | null = null
    let fromSearch = false
    // Read when the selection changes, before the card is drawn again.
    return useStore.subscribe((state, prev) => {
      if (state.selection === prev.selection) return
      const focused = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
      const inCard = !!focused && !!card()?.contains(focused)
      const step = openerStep(!!prev.selection, !!state.selection, inCard)
      if (step === 'take') {
        opener = focused && openerOf(focused)
        fromSearch = !!focused?.closest('[data-search]')
        openerPick = focused?.closest<HTMLElement>('[data-pick]')?.dataset.pick ?? (state.selection ? pickKey(state.selection) : null)
      }
      if (step === 'keep' || step === 'take') return
      const back = opener
      const pick = openerPick
      const searched = fromSearch
      opener = null
      openerPick = null
      if (step === 'drop' || !back || !focused?.matches(':focus-visible')) return
      // Once what the card covered is drawn. The card's own button may still hold the focus while the card
      // animates out; anything else that took it meanwhile keeps it.
      requestAnimationFrame(() => {
        const now = document.activeElement
        if (now && now !== document.body && now !== focused) return
        const row = () => (pick ? card()?.querySelector<HTMLElement>(`[data-pick="${CSS.escape(pick)}"]`) : null)
        // A phone's search field is gone once something is chosen in it: the button that opens it stands there again.
        const target = back.isConnected ? back : searched ? document.querySelector<HTMLElement>('[data-opens-search]') : row()
        target?.focus()
      })
    })
  }, [card])
}

/** A pick made in a menu, which closes with it, was opened by the menu's button. */
function openerOf(el: HTMLElement): HTMLElement {
  const menu = el.closest<HTMLElement>('[role="dialog"][id]')
  return (menu && document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(menu.id)}"]`)) || el
}
