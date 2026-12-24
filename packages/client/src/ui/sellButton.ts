import { carResale, type OwnedCar } from '@chip-chums/shared';
import { h } from './dom';

/** Sells a car: it asks once more first, as there's no getting it back. */
export function sellButton(car: OwnedCar, sell: (carId: string) => void): HTMLButtonElement {
  const price = `$${carResale(car).toLocaleString('en-US')}`;
  let sure = false;
  const button = h(
    'button',
    {
      className: 'btn small',
      onclick: () => {
        if (sure) {
          button.disabled = true;
          return sell(car.id);
        }
        sure = true;
        button.textContent = `Sure? Sell for ${price}`;
      },
    },
    `Sell for ${price}`,
  );
  return button;
}
