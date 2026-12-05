import { NavigationController } from '../../src/application/controllers/navigation-controller.ts';
import { HashNavigationAdapter } from '../../src/adapters/browser/hash-navigation.ts';

export function createTestNavigation(): NavigationController {
  return new NavigationController(new HashNavigationAdapter(window));
}
