import { Separator } from '../ui/separator'
import { SidebarTrigger } from '../ui/sidebar'
import { AppBreadcrumbs } from './app-breadcrumbs'
import { ThemeToggle } from './theme-toggle'

const AppHeader = () => {
  return (
    <header className='flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4'>
      <SidebarTrigger className='-ml-1' />
      <Separator orientation='vertical' className='mr-1 data-[orientation=vertical]:h-4' />
      <AppBreadcrumbs />
      <div className='ml-auto shrink-0'>
        <ThemeToggle />
      </div>
    </header>
  )
}

export default AppHeader
