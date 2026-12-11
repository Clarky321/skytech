export const trainingTools = {
  subnet: 'Диапазон IPv4',
  vlsm: 'Планирование VLSM',
  routes: 'Выбор маршрута',
  raid: 'Ёмкость RAID',
  headers: 'Поля почтового заголовка',
  ndr: 'Диагностика доставки',
  arp: 'Обмен ARP',
  tcp: 'Установление TCP-соединения',
  mail: 'Доставка почты',
  gpo: 'Порядок применения GPO',
  dhcp: 'Выдача адреса DHCP',
};
export type TrainingTool = keyof typeof trainingTools;
