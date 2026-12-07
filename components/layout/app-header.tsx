import { SidebarTrigger } from '../ui/sidebar'
import { ThemeToggle } from './theme-toggle'

const AppHeader = () => {
  return (
    <header className='flex h-14 shrink-0 items-center gap-2 border-b px-4 bg-background' >
        <SidebarTrigger />
        <div className='ml-auto'>
          <ThemeToggle />
        </div>
    </header>
  )
}

export default AppHeader
