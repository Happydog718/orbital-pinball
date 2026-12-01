import { table } from '../config/tableLayout.js';

const ids = shapes => shapes.map(shape => shape.id);
export const missions = [
  { name:'靶标演习', hint:'击倒三个不同的橙色靶', events:['target'], ids:ids(table.targets), distinct:true, goal:3, reward:50000 },
  { name:'燃料紧急补给', hint:'通过燃料道、击靶补油或集齐三盏通道灯', events:['refill','lane_set'],
    ids:[table.fuel.id,...ids(table.lanes),...ids(table.targets)], goal:1, reward:60000 },
  { name:'虫洞探测', hint:'让虫洞捕获钢球两次', events:['wormhole_enter'], ids:[table.hole.id], goal:2, reward:75000 },
  { name:'超空间跃迁', hint:'完整通过高架斜坡两次', events:['ramp_exit'], ids:[table.ramp.id], goal:2, reward:100000 },
  { name:'外星突袭', hint:'累计撞击电磁弹柱十二次', events:['bumper'], ids:ids(table.bumpers), goal:12, reward:120000 }
];

export class MissionState {
  completed = 0;
  progress = 0;
  targetsHit = new Set();
  get current() { return missions[this.completed % missions.length]; }

  guides(id) {
    return this.current.ids.includes(id) && !this.targetsHit.has(id);
  }

  advance(type, id) {
    const task = this.current;
    if (!task.events.includes(type) || !this.guides(id)) return;
    if (task.distinct) this.targetsHit.add(id);
    this.progress++;
    if (this.progress < task.goal) return;
    this.completed++;
    this.progress = 0;
    this.targetsHit.clear();
    return task;
  }
}
