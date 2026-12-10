import { useState } from 'react';
import { PHOTOS } from './content/photos';
import { PHOTOS_PER_GAME, pickPhotos, type Playlist, type SpotCount } from './game/playlist';
import { readRecent, rememberPlayed } from './lib/recent';
import { PlayScreen } from './ui/PlayScreen';
import { TitleScreen } from './ui/TitleScreen';

type Screen = { name: 'title' } | { name: 'play'; playlist: Playlist; run: number };

/** Every game is 4 photos drawn at random, favouring ones you haven't seen lately. */
function newGame(count: SpotCount): Playlist {
  const photos = pickPhotos(PHOTOS, PHOTOS_PER_GAME, readRecent());
  rememberPlayed(photos.map((p) => p.id));
  return { count, photos };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  if (screen.name === 'title') return <TitleScreen onSolo={(count) => setScreen({ name: 'play', playlist: newGame(count), run: 0 })} />;
  return (
    <PlayScreen
      key={screen.run}
      playlist={screen.playlist}
      onExit={() => setScreen({ name: 'title' })}
      onReplay={() => setScreen({ name: 'play', playlist: newGame(screen.playlist.count), run: screen.run + 1 })}
    />
  );
}
