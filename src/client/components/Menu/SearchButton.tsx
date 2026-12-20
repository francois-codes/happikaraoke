import { useDispatch } from '@/store'
import { ReactElement } from 'react'
import { IoSearch } from 'react-icons/io5'
import { Button } from '../ui/button'

/** Header button that opens the song search (same window as ⌘K and the @ key). Wide screens only: the header has no room on an iPad. */
export function SearchButton(): ReactElement {
  const dispatch = useDispatch()
  const isMobile = window.innerWidth < 768

  return (
    <Button
      aria-label="Rechercher une chanson"
      title="Rechercher une chanson (⌘K)"
      data-search-button
      className="hidden xl:inline-flex"
      onClick={() => dispatch({ suggestionOpen: true })}
    >
      <IoSearch size={isMobile ? 16 : 24} />
    </Button>
  )
}
