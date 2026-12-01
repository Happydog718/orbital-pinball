export const ranks = [
  ['太空军校生', 0], ['少尉', 1], ['中尉', 2], ['上尉', 3], ['少校', 5],
  ['中校', 7], ['上校', 10], ['准将', 13], ['舰队司令', 16]
].map(([name, required], index) => ({ name, required, reward: index * 25000 }));

export function rankFor(completed) {
  return ranks.findLast(rank => completed >= rank.required);
}
