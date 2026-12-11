function address(s: string): number {
  const parts = s.split('.');
  if (parts.length !== 4 || parts.some((v) => !/^\d{1,3}$/.test(v) || Number(v) > 255))
    throw Error('Введите IPv4 из четырёх октетов 0–255');
  return parts.reduce((value, v) => value * 256 + Number(v), 0);
}
function format(ip: number) {
  return [24, 16, 8, 0].map((bits) => Math.floor(ip / 2 ** bits) % 256).join('.');
}
function network(value: string) {
  const match = /^([^/]+)\/(\d{1,2})$/.exec(value.trim());
  if (!match?.[1] || match[2] === undefined || +match[2] > 32)
    throw Error('Укажите сеть в формате IPv4/CIDR');
  const bits = +match[2],
    size = 2 ** (32 - bits);
  const start = Math.floor(address(match[1]) / size) * size;
  return { start, size, bits, end: start + size - 1 };
}
export function subnet(s: string) {
  const n = network(s);
  return (
    format(n.start) + '/' + String(n.bits) + ' — ' + format(n.end) + ' · адресов ' + String(n.size)
  );
}
export function vlsm(input: string) {
  const [cidr, ...rest] = input.trim().split(/\s+/);
  const net = network(cidr ?? '');
  if (!rest.length || rest.some((v) => !/^\d+$/.test(v) || +v < 1 || +v > 2 ** 32 - 2))
    throw Error('После CIDR перечислите требуемое число узлов через пробел');
  let cursor = net.start;
  return rest
    .map(Number)
    .sort((a, b) => b - a)
    .map((count) => {
      const bits = Math.ceil(Math.log2(count + 2)),
        size = 2 ** bits,
        start = cursor;
      cursor += size;
      if (cursor > net.end + 1) throw Error('Для всех подсетей недостаточно адресов');
      return (
        String(count) +
        ' узлов · ' +
        format(start) +
        '/' +
        String(32 - bits) +
        ' · ' +
        format(start + 1) +
        ' — ' +
        format(cursor - 2)
      );
    })
    .join('\n');
}
export function route(input: string) {
  const [dest, ...routes] = input.trim().split(/\r?\n/);
  const ip = address(dest ?? '');
  const candidates = routes
    .filter((s) => s.trim())
    .map((line, i) => {
      const [cidr, via, cost = '0', ...extra] = line.trim().split(/\s+/);
      if (!via || extra.length || !/^\d+$/.test(cost))
        throw Error('Строка маршрута: CIDR шлюз метрика');
      return { ...network(cidr ?? ''), via, cost: Number(cost), i };
    });
  const best = candidates
    .filter((n) => n.start <= ip && ip <= n.end)
    .sort((a, b) => b.bits - a.bits || a.cost - b.cost || a.i - b.i)[0];
  return best
    ? format(best.start) + '/' + String(best.bits) + ' → ' + best.via
    : 'Подходящего маршрута нет';
}
export function raid(input: string) {
  const parts = input.trim().split(/\s+/);
  const [level, nRaw, sizeRaw] = parts;
  const n = Number(nRaw),
    size = Number(sizeRaw);
  if (parts.length !== 3 || !Number.isInteger(n) || !Number.isFinite(size) || size <= 0)
    throw Error('Формат: уровень число_дисков ёмкость_TiB');
  let usable = 0;
  if (level === '0' && n >= 2) usable = n;
  if (level === '1' && n >= 2) usable = 1;
  if (level === '5' && n >= 3) usable = n - 1;
  if (level === '6' && n >= 4) usable = n - 2;
  if (level === '10' && n >= 4 && n % 2 === 0) usable = n / 2;
  if (!usable) throw Error('Проверьте число дисков для RAID 0, 1, 5, 6 или 10');
  return String(usable * size) + ' TiB до форматирования, при дисках одинаковой ёмкости';
}
export function mailHeaders(input: string) {
  const header = (input.split(/\r?\n\r?\n/)[0] ?? '').replace(/\r?\n[ \t]+/g, ' ');
  return (
    header
      .split(/\r?\n/)
      .filter((v) => /^(from|to|date|subject|message-id|received|authentication-results):/i.test(v))
      .join('\n') || 'Поддерживаемые поля не найдены'
  );
}
export function deliveryStatus(input: string) {
  const code = /\b([245])\.(\d{1,3})\.(\d{1,3})\b/.exec(input);
  if (!code) throw Error('Укажите расширенный SMTP-статус вида 5.1.1');
  const classes: Record<string, string> = {
    '2': 'Успешная доставка',
    '4': 'Временная ошибка',
    '5': 'Постоянная ошибка',
  };
  const subjects = [
    'общий статус',
    'адрес',
    'почтовый ящик',
    'почтовая система',
    'сеть или маршрутизация',
    'протокол доставки',
    'содержимое сообщения',
    'политика или безопасность',
  ];
  return (
    code[0] +
    ' · ' +
    (classes[code[1] ?? ''] ?? 'Неизвестный класс') +
    ' · ' +
    (subjects[Number(code[2])] ?? 'уточните причину по диагностике сервера')
  );
}
