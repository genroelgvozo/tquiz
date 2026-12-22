/** Stake toggle label with the real numbers: a right answer gives 2 × nominal, a wrong one or none takes the nominal. */
export function stakeLabel(nominal: number): string {
  return `Ставка: верно +${2 * nominal}, ошибка −${nominal}`;
}
