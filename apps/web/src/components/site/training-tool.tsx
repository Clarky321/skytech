'use client';
import { useState } from 'react';
import { subnet, vlsm, route, raid, mailHeaders, deliveryStatus } from '@skytech/tools-core';
import type { TrainingTool } from '@/lib/training-tools';
const sequences = {
  arp: [
    'На одном Ethernet-сегменте узел проверяет ARP-кэш для IPv4 соседнего узла.',
    'При промахе узел рассылает широковещательный ARP-запрос.',
    'Владелец IPv4 отвечает своим MAC-адресом.',
    'Отправитель кэширует соответствие и адресует кадр соседу.',
  ],
  tcp: [
    'Клиент отправляет SYN с начальным номером последовательности x.',
    'Сервер отправляет SYN + ACK с номером y и подтверждением x + 1.',
    'Клиент подтверждает y + 1. Соединение установлено.',
  ],
  mail: [
    'Клиент передаёт письмо серверу отправки.',
    'Сервер определяет сервер назначения по MX домена получателя.',
    'SMTP-серверы обмениваются конвертом и содержимым.',
    'Сервер назначения помещает принятое сообщение в почтовый ящик.',
  ],
  gpo: [
    'В базовой модели без принудительных ссылок и фильтров первой применяется локальная политика.',
    'Затем применяются связанные политики сайта.',
    'После сайта обрабатываются политики домена.',
    'Далее следуют OU от родителя к дочерней. Для конфликтующего обычного параметра приоритет у применённой последней настройки.',
  ],
  dhcp: [
    'Discover — клиент ищет сервер.',
    'Offer — сервер предлагает адрес.',
    'Request — клиент запрашивает предложенную аренду.',
    'ACK — сервер подтверждает аренду.',
  ],
};
const calculators = {
  subnet: { fn: subnet, sample: '192.0.2.17/27', label: 'IPv4 и длина префикса' },
  vlsm: { fn: vlsm, sample: '192.0.2.0/24 60 28 12', label: 'Сеть и число узлов каждой подсети' },
  routes: {
    fn: route,
    sample: '192.0.2.7\n0.0.0.0/0 gateway 10\n192.0.2.0/24 local 20',
    label: 'Адрес назначения, затем строки CIDR, шлюз и метрика',
  },
  raid: { fn: raid, sample: '5 4 2', label: 'Уровень RAID, число дисков и ёмкость одного в TiB' },
  headers: {
    fn: mailHeaders,
    sample: 'From: sender@example.test\nTo: reader@example.test',
    label: 'Заголовки сообщения',
  },
  ndr: { fn: deliveryStatus, sample: '550 5.1.1', label: 'Статус из отчёта о доставке' },
};
export function TrainingToolView({ tool }: { tool: TrainingTool }) {
  const seq = Object.hasOwn(sequences, tool) ? sequences[tool as keyof typeof sequences] : null;
  const calc = Object.hasOwn(calculators, tool)
    ? calculators[tool as keyof typeof calculators]
    : null;
  const [step, setStep] = useState(0),
    [value, setValue] = useState(calc?.sample ?? '');
  if (seq)
    return (
      <section className="tool-panel">
        <p>
          Шаг {step + 1} из {seq.length}
        </p>
        <h2>{seq[step]}</h2>
        <button
          disabled={step === 0}
          onClick={() => {
            setStep(step - 1);
          }}
        >
          Назад
        </button>
        <button
          disabled={step >= seq.length - 1}
          onClick={() => {
            setStep(step + 1);
          }}
        >
          Дальше
        </button>
      </section>
    );
  if (!calc) return null;
  let result: string;
  try {
    result = calc.fn(value);
  } catch (err) {
    result = err instanceof Error ? err.message : 'Проверьте ввод';
  }
  return (
    <section className="tool-panel">
      <label>
        {calc.label}
        <textarea
          maxLength={64000}
          rows={5}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
          }}
        />
      </label>
      <h2>Результат</h2>
      <pre aria-live="polite">{result}</pre>
    </section>
  );
}
