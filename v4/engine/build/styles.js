/**
 * Looks. A new style is a new entry:
 *   wallSurface, wall    material and colours of the walls         timber, trim, eaves, frame   woodwork, from dark to pale
 *   framed               half-timbered: posts, rails and braces    boards     walls of planks instead of panels
 *   base                 what is different on the ground floor     rubble     walls of rough stones
 *   roof, cover, tile, thick    colours, surface and size of the tiles, and their thickness as a share of it
 *   eave, sag            how far the roof reaches out, and how much its ridge has sunk
 *   stoneTrim, louvres, balcony, arch    which details it uses
 *   inside               the rooms: colours of the walls, of the floor and of the boards at the foot of the walls, which are `high` metres tall
 *   breast               what the chimney is made of inside: 'stone', 'brick' or 'limewash'
 */
export const STYLES = {
  storybook: { wallSurface: 'plaster', wall: ['#e6d3b0', '#dfc7a2', '#e8dcc4', '#dcbf95'], timber: '#442a18', trim: '#5e3c22', eaves: '#8a5d38', roof: ['#a3604a', '#8c4b3a', '#b2745a', '#7c4a40', '#a77762', '#93584a'], accent: ['#3d6152', '#355a70', '#7c3a2b', '#4f6136'], stone: '#a39a8c', inside: { wall: '#e6d6b8', floor: '#80603f', boards: '#5e4029', high: 0.17 }, breast: 'stone', framed: true, tile: 0.29, sag: 0.12, arch: true },
  cottage: { wallSurface: 'plaster', wall: ['#ece2cc', '#e4d5b8', '#dcc7a8'], timber: '#4d3421', trim: '#6b4a2e', eaves: '#7a5836', roof: ['#a3895a', '#9b8154', '#ab9264'], cover: 'thatch', tile: 0.42, thick: 0.26, accent: ['#47684f', '#8a4a35', '#3f6177'], stone: '#aaa08d', inside: { wall: '#eee4cf', floor: '#8c6c48', boards: '#8b6b49', high: 0.17 }, breast: 'limewash', framed: true, eave: 0.55, sag: 0.2, arch: true },
  seaside: { wallSurface: 'plaster', wall: ['#e7e2d5', '#cfd9d7', '#e9d9c0', '#d7ddd3'], timber: '#857059', trim: '#d9d2c3', eaves: '#9a8468', frame: '#e6e0d2', roof: ['#5a6065', '#4a5055', '#6c7173', '#606467'], accent: ['#33627a', '#8a4335', '#4a7262', '#a87d3c'], stone: '#aba494', inside: { wall: '#e4e6dd', floor: '#a08762', boards: '#b9c7c6', high: 0.9 }, breast: 'limewash', louvres: true, balcony: true, arch: 'stone' },
  chalet: { wallSurface: 'wood', boards: true, wall: ['#7d5839', '#6e4d33', '#8a6543'], base: { wallSurface: 'stone', wall: '#857c6f', boards: false, rubble: true }, timber: '#4d3524', trim: '#6d4b30', eaves: '#7f5d3e', roof: ['#6d5d50', '#5d5045', '#7a6b5e', '#66584c'], tile: 0.31, accent: ['#7c3127', '#31584a', '#3d5a78'], stone: '#8f897f', inside: { wall: '#e2d2b4', floor: '#76553a', boards: '#7c5a3b', high: 1.15 }, breast: 'stone', eave: 0.85, balcony: true, arch: 'stone' },
  town: { wallSurface: 'brick', wall: ['#a08c80', '#b09a88', '#94867f', '#a58374'], timber: '#d8cebb', trim: '#e2d9c7', eaves: '#8f8272', roof: ['#4c4f55', '#3e4147', '#5d5d60'], tile: 0.25, accent: ['#2b473e', '#5a2d2b', '#2a3c52'], stone: '#bbb09c', inside: { wall: '#d9cfb8', floor: '#7a583a', boards: '#4f6357', high: 0.95 }, breast: 'brick', stoneTrim: true },
};
