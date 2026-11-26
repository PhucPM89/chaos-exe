export const WORLD = {
  WIDTH: 1800,
  HEIGHT: 1060,
  TICK_RATE: 60,
};

export const CHARACTERS = [
  {
    id: 'knight',
    model: 'Knight.glb',
    name: 'Sir Arthur',
    title: 'Hiệp Sĩ Giáp Thép',
    tagline: 'Áo giáp sáng choang, sẵn sàng càn lướt mọi đấu trường.',
    defaultColor: '#00f5d4',
  },
  {
    id: 'mage',
    model: 'Mage.glb',
    name: 'Merlin-X',
    title: 'Pháp Sư Hư Không',
    tagline: 'Áo choàng phép thuật, chuyên gia bẻ cong luật chơi.',
    defaultColor: '#7b61ff',
  },
  {
    id: 'rogue',
    model: 'Rogue.glb',
    name: 'Viper',
    title: 'Sát Thủ Bóng Đêm',
    tagline: 'Nhanh nhẹn, lén lút và cực kỳ nguy hiểm ở cự ly gần.',
    defaultColor: '#ff4d6d',
  },
  {
    id: 'barbarian',
    model: 'Barbarian.glb',
    name: 'Grog',
    title: 'Chiến Binh Cuồng Nộ',
    tagline: 'Cơ bắp cuồn cuộn, chuyên húc văng đối thủ khỏi sàn.',
    defaultColor: '#ff9f1c',
  },
  {
    id: 'ranger',
    model: 'Rogue_Hooded.glb',
    name: 'Robin',
    title: 'Xạ Thủ Áo Choàng',
    tagline: 'Trùm mũ bí ẩn, thiện xạ số 1 trong các pha đấu súng.',
    defaultColor: '#80ed99',
  },
  {
    id: 'skeleton',
    model: 'Skeleton_Warrior.glb',
    name: 'Skully',
    title: 'Xương Khô Bất Tử',
    tagline: 'Bộ xương tấu hài nhưng lì đòn bậc nhất server.',
    defaultColor: '#ffd166',
  },
];

export const SHAPES = CHARACTERS.map((c) => c.id);

export const COLORS = [
  '#00f5d4', // cyan
  '#ff4d6d', // crimson pink
  '#ffd166', // gold
  '#7b61ff', // electric violet
  '#4cc9f0', // sky blue
  '#80ed99', // mint green
  '#ff9f1c', // neon orange
  '#f72585', // magenta
];

export const EMOTES = {
  1: { label: 'BONK!', color: '#ffd166', pitch: 320 },
  2: { label: 'SUS 👀', color: '#ff4d6d', pitch: 520 },
  3: { label: 'RIP 💀', color: '#a8b2d1', pitch: 220 },
  4: { label: 'LỪA ĐẢO!', color: '#00f5d4', pitch: 640 },
};

export const MODES = {
  arena: {
    id: 'arena',
    name: 'SÚNG LỖI & THẺ ĐỘT BIẾN',
    genre: 'Action Roguelite',
    tagline: 'Bắn nhau tích điểm & bốc thẻ nâng cấp cộng dồn siêu dị!',
    controls: 'WASD di chuyển • Chuột ngắm & bắn • Space lướt (Dash)',
    accent: '#ff4d6d',
  },
  race: {
    id: 'race',
    name: 'ĐƯỜNG ĐUA ĐỊA NGỤC',
    genre: 'Platformer Xây Bẫy',
    tagline: 'Mỗi lượt tự đặt bẫy lên bản đồ rồi cùng nhau vượt ải!',
    controls: 'A/D chạy • W/Space nhảy (Double Jump) • Chuột đặt bẫy lúc Build',
    accent: '#ffd166',
  },
  stealth: {
    id: 'stealth',
    name: 'TRÀ TRỘN GIỮA ĐÁM BOT',
    genre: 'Social Stealth',
    tagline: 'Giả vờ làm Bot đi hack trạm, đấm nhầm Bot sẽ bị báo động đỏ!',
    controls: 'WASD di chuyển • Đứng ở vòng vàng để Hack • Click/Space đấm cướp điểm',
    accent: '#7b61ff',
  },
  heist: {
    id: 'heist',
    name: 'KHO NĂNG LƯỢNG & CƯỚP BÓC',
    genre: 'Chiến Thuật Phá Hoại',
    tagline: 'Gom lõi năng lượng về nhà, cướp kho bạn bè & ném bom phá hủy!',
    controls: 'WASD di chuyển • Tự nhặt/nộp lõi • Click/Space đẩy sóng xung kích',
    accent: '#00f5d4',
  },
};

export const GLITCHES = [
  {
    id: 'NORMAL',
    name: 'Server Ổn Định (Hiếm)',
    desc: 'Không có lỗi vật lý — đấu kỹ năng thuần túy.',
  },
  {
    id: 'SLIPPERY',
    name: 'Sàn Băng Trơn Tuột',
    desc: 'Quán tính trượt mạnh hơn, phanh cực gắt!',
  },
  {
    id: 'TURBO',
    name: 'Ép Xung x1.25',
    desc: 'Tốc độ di chuyển tăng 25% cho tất cả mọi người.',
  },
  {
    id: 'BIG_LEADER',
    name: 'Top 1 Phình To',
    desc: 'Người đang dẫn đầu bảng to hơn 35% (dễ bị hội đồng!).',
  },
  {
    id: 'TINY_CHAOS',
    name: 'Thế Giới Tí Hon',
    desc: 'Mọi người thu nhỏ 22%, né đạn và luồn lách cực nhanh.',
  },
];

export const ARENA_CARDS = [
  { id: 'BOUNCE', name: 'Đạn Nảy Tường', desc: 'Đạn dội lại tối đa +2 lần khi chạm tường.' },
  { id: 'TRIPLE', name: 'Bắn Chùm 3 Tia', desc: 'Mỗi phát bắn ra 3 viên hình quạt.' },
  { id: 'RAPID', name: 'Xả Đạn Liên Thanh', desc: 'Tốc độ bắn nhanh hơn 40%.' },
  { id: 'GIANT', name: 'Đạn Khổng Lồ', desc: 'Đạn to hơn 60% và gây +12 sát thương.' },
  { id: 'VAMPIRE', name: 'Hút Máu Lỗi', desc: 'Hồi +14 HP mỗi phát bắn trúng đối thủ.' },
  { id: 'SPEED', name: 'Giày Đốt Nitro', desc: 'Tăng +25% tốc độ chạy & hồi Dash nhanh.' },
  { id: 'DASH_BOMB', name: 'Lướt Thả Mìn', desc: 'Mỗi lần Dash để lại 1 quả mìn nổ chậm.' },
];

export const RACE_TRAPS = [
  { id: 'platform', name: 'Bệ Đứng', color: '#4cc9f0', desc: 'Bệ thép an toàn giúp nhảy qua hố.' },
  { id: 'bounce', name: 'Lò Xo Bật Cao', color: '#80ed99', desc: 'Đạp vào phóng vọt lên trời!' },
  { id: 'saw', name: 'Cưa Xoay', color: '#ff4d6d', desc: 'Lưỡi cưa tử thần xoay liên tục.' },
  { id: 'ice', name: 'Sàn Băng Trơn', color: '#a8dadc', desc: 'Trơn tuột dễ trượt chân xuống vực.' },
  { id: 'turret', name: 'Pháo Bắn Đạn', color: '#ff9f1c', desc: 'Bắn đạn ngang định kỳ mỗi 1.8 giây.' },
  { id: 'boost', name: 'Băng Chuyền Tốc Độ', color: '#ffd166', desc: 'Đẩy nhân vật vọt về phía trước.' },
];

export const INTERVENTION_CARDS = [
  { id: 'SHIELD_START', name: 'Giáp Khởi Đầu', desc: 'Bắt đầu vòng sau với lợi thế phòng thủ/tốc độ.' },
  { id: 'BOUNTY_TOP1', name: 'Truy Nã Top 1', desc: 'Đánh dấu Top 1 rực sáng, hạ gục nó được thưởng thêm điểm!' },
  { id: 'BLIND_SHOCK', name: 'Sốc Tầm Nhìn', desc: 'Phát xung gây choáng nhẹ Top 1 sau 20 giây đầu vòng.' },
];
