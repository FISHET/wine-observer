import { CellarPage } from './CellarPage.tsx';
import { ConsumedPage } from './ConsumedPage.tsx';
import { Footer } from './Footer.tsx';
import { HomePage, NotFoundPage } from './HomePage.tsx';
import { InventoryPage } from './InventoryPage.tsx';
import { MessagesProvider } from './messages.tsx';
import { usePath } from './router.tsx';
import { ScoresPage } from './ScoresPage.tsx';
import { SiteMenu } from './SiteMenu.tsx';
import { StatsPage } from './StatsPage.tsx';

function Page() {
  switch (usePath()) {
    case '/':
      return <HomePage />;
    case '/cellar':
      return <CellarPage />;
    case '/inventory':
      return <InventoryPage />;
    case '/stats':
      return <StatsPage />;
    case '/consumed':
      return <ConsumedPage />;
    case '/scores':
      return <ScoresPage />;
    default:
      return <NotFoundPage />;
  }
}

/**
 * Every page, with the footer they all share. The menu is on every page but
 * home, whose cards already link to each page.
 */
export function App() {
  const home = usePath() === '/';

  return (
    <MessagesProvider>
      {!home && <SiteMenu />}
      <Page />
      <Footer />
    </MessagesProvider>
  );
}
