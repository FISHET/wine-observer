import { CellarPage } from './CellarPage.tsx';
import { ConsumedPage } from './ConsumedPage.tsx';
import { Footer } from './Footer.tsx';
import { HomePage, NotFoundPage } from './HomePage.tsx';
import { InventoryPage } from './InventoryPage.tsx';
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

/** Every page, with the menu and footer they all share. */
export function App() {
  return (
    <>
      <SiteMenu />
      <Page />
      <Footer />
    </>
  );
}
