import { NotificationBell } from '@/features/notifications/components/notification-bell'
import { PikaButton } from '@/features/pika/components/pika-button'
import { FavouriteButton, HiddenMark } from '@/features/sidebar/components/page-marks'
import { WhenOpen } from '@/features/sidebar/components/sidebar-context'
import { Separator } from '../ui/separator'
import { SidebarTrigger } from '../ui/sidebar'
import { AppBreadcrumbs } from './app-breadcrumbs'
import { ThemeToggle } from './theme-toggle'

const AppHeader = ({ signedIn = false }: { signedIn?: boolean }) => {
  return (
    <header data-pika='frame' className='flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4'>
      <SidebarTrigger className='-ml-1' />
      <Separator orientation='vertical' className='mr-1 data-[orientation=vertical]:h-4' />
      <AppBreadcrumbs />
      {signedIn && <FavouriteButton />}
      <HiddenMark />
      {/* On the left, room for the focus music's button, which floats there until it is dragged somewhere else. */}
      <div className='ml-auto flex shrink-0 items-center gap-2 sm:pl-16 lg:pl-42'>
        {signedIn && <WhenOpen page='/pika'><PikaButton /></WhenOpen>}
        <WhenOpen page='/notifications'><NotificationBell signedIn={signedIn} /></WhenOpen>
        <ThemeToggle />
      </div>
    </header>
  )
}

export default AppHeader
