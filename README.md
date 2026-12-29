# Catacombs

A first-person expedition into torch-lit catacombs. Pack your gear at camp, go down, **collect treasure, survive and
go deeper**: every floor is bigger, darker and more crowded with the restless dead than the one above. Food, bolts,
shells and torches run out, so spend them carefully. Fight with a crossbow, a sword and shield, and the axes, maces, spears, greatswords, daggers and longbows you find; they all wear out and break:
**where you hit matters**: every skeleton and zombie tracks damage per body part.

Runs in the browser on PC and phone, with no install needed. An experimental version set in a ruined modern town at night
is playable at [/town/](https://vasiliy-droid-tst.github.io/Catacombs-/town/) (source: the `survivor-town` branch; the copy in `town/`
shares `vendor/` with the main game and keeps its own records and co-op rooms). Built with [Babylon.js](https://www.babylonjs.com/) (Apache 2.0).
All textures and sounds are generated in code, so the game ships no image or audio files.

## Hit zones

| Zone | Damage | What happens when it breaks |
| --- | --- | --- |
| Head | ×2.5 | Skull pops off: dead in one bolt |
| Torso | ×1 | Collapses into a heap of bones |
| Arm (each) | ×0.6 | Arm falls off: slower attacks; with no arms it can only bite |
| Leg (each) | ×0.6 | Leg falls off: it crawls after you |

Each hit comes off that part's own health and the body's total health, so enough limb hits also finish it.
The panel in the top-left shows the last one you hit, part by part. Press **H** to see the invisible hitboxes.

**Your own wounds** show the same way, on the figure beside your Vitality bar (with the list of parts above it on a
computer): each blow marks where it landed, from green through yellow and orange to red. Crawlers bite your legs, a
brute's blows land high and a goblin's low, the side a blow comes from takes more of it, and what gets through the
shield jars the arm behind it. It is a picture of the damage only: Vitality alone decides when you go down. Being
revived closes the wounds in proportion.

## The dead

| | Skeleton | Zombie | Goblin | Orc brute |
| --- | --- | --- | --- | --- |
| Health (body · head · torso · arm · leg) | 100 · 50 · 100 · 25 · 25 | 180 · 70 · 150 · 40 · 45 | 60 · 30 · 60 · 15 · 18 | 280 · 110 · 230 · 65 · 75 |
| Hits for | 15 (bite 6) | 20 (bite 9) | 9 | 32 |
| Size and speed | man-sized, quick | man-sized, slow | small, very quick | huge, slow |
| Head | one bolt or one sword blow | survives a bolt; one sword blow | anything kills it | two sword blows (or a bolt and a blow) |

Zombies groan when they wake, growl before they grab, and go down in one piece: their knees buckle, they start to
tip (forward or back, depending on where the killing blow came from), and then they go limp as **ragdolls**, falling
loosely the rest of the way, arms and legs flopping where they land. Every body that isn't bone does the same.
Walk into a body and you **kick it** out of your way: it slides and tumbles the way you were going, harder the faster you
walk (big ones, like brutes, bloaters and the Golden Knight, barely budge). Dead spiders slide and spin.
Skeletons sag, then come apart into a heap of bones, and the bones scatter when you walk through them. Every hit makes the dead flinch where it landed:
a head snaps back, a torso twists, a struck leg buckles. The flesh ones breathe while they stand,
and all of them keep their feet on stairs and ramps.
Goblins cackle, dart in and stab with daggers; they wake from further away.
Brutes roar, stomp, and swing a spiked club with long reach. They don't flinch once a swing has started,
and a club blow pushes almost half its damage through a raised shield, so time your blocks.

### War bands and evil men

| | Orc | Raider | Raider archer | Sorcerer |
| --- | --- | --- | --- | --- |
| Health (body) | 150 | 95 | 75 | 100 |
| Hits for | 19 | 14, often twice | 16 an arrow | 17 a fireball, 8 to anyone close by |
| How it fights | steady, a round shield and a cleaver | quick, sword held ready | keeps 10 m away and shoots | burns you from afar, wards friends, vanishes |

**Goblins and orcs** march together: two or three goblins and an orc, from floor 5 on sometimes two orcs, now and then a brute.
**Evil men** come in gangs: raiders with an archer, and from floor 3 on sometimes a **sorcerer** (two raiders and
an archer on floor 2; a pair of grave robbers on floor 1). No two raiders look quite alike.
**Sorcerers** throw fireballs that fly straight and burst where they land: block them or step aside, but not into a wall.
They ward their friends in a shell of light that takes more than half of every blow for six seconds, and when you come within
sword's reach they vanish and appear some metres away. Rush one again before the trick is ready, or shoot him first.

### Newer horrors

| | Cave spider | Ghoul | Skeleton archer | Bloater | Necromancer |
| --- | --- | --- | --- | --- | --- |
| Health (body) | 70 | 120 | 85 | 150 | 90 |
| Hits for | 11 (and a 14 pounce) | 16, often twice | 16 an arrow | 34 when it bursts | 14 a ball of witch-fire |
| How it fights | runs along walls and ceilings, drops on you | sprints, leaps, claws twice | keeps its distance and shoots | waddles close and bursts | keeps away, throws fire, raises the dead |

**Cave spiders** are fast and climb: on the way to you they run up the walls and across the ceiling, then leap
down from above. Knock one off with any hit; dead ones flip onto their backs and curl their legs.
**Ghouls** sprint, pounce from a few metres away and follow one claw with the other.
**Skeleton archers** keep 9 m or so away, back off if you close in, and loose arrows you can block with the shield.
**Bloaters** are slow, swollen with bile, and burst when they reach you or when they die: kill them from a distance.
**Necromancers** throw homing balls of witch-fire (block them, or step aside late), and call up to three skeletons out of the floor
around them. Kill the necromancer first: the raised dead stay, but no more come.

### Bats and the drowned

| | Bat | Drowned eel |
| --- | --- | --- |
| Health (body) | 32 | 170 |
| Hits for | 7 a bite | 22 a lunge |
| How it fights | hangs from the roof, circles, swoops | waits under deep water, rears up and lunges |

**Bats** hang upside down from the ceiling (or circle above the graveyard) until you come close, then flutter
around you, in and out of sword reach, and swoop in to bite. They are fragile: one clean blow, bolt or arrow. Clip a wing and
the bat drops to the floor and crawls. They live everywhere, but swarm in the rock tunnels and caves.
**Drowned eels** lie in deep water (floor 2's lake and the drowned caves), only their pale eyes showing. Wade in or stand at
the edge and one rears out of the water, mouth open, and lunges. They never leave the water: step back onto dry rock
and shoot. Cut off the tail and it can barely swim.

**Armoured** skeletons, zombies, goblins, orcs, brutes, raiders, archers and ghouls appear from floor 4 on (more often the deeper you go).
A helmet and breastplate soak up most of a blow and wear down as you hit them; sparks fly and the plate clangs.
A mace beats through it best, a stab (sword lunge) or a spear next; bolts mostly glance off. Once a plate breaks it falls away.

### Blood

Everything that isn't bone bleeds: a sword cut flings blood sideways along the stroke, a bolt or a stab sprays it out behind
the wound, drops land as splats on the floor, and dark wounds stay on the body where it was hit. When it dies a pool slowly
spreads out from under the body. Spiders bleed green ichor, bloaters yellow bile. Skeletons only chip.

## The great foes

Every fifth floor (5, 10, 15…) is a great foe's hall: an antechamber with supplies, then a pillared arena where something waits.
The way down stays sealed until it falls. There are three: **the Golden Knight** on floor 5, **the Drowned King** in the halls with
water (10, 20, 30…) and **the Ember Lord** in the halls ringed with lava (15, 25, 35…).

### The Golden Knight

A towering knight in gilt plate, a crown of sun rays on his helm and a torn crimson cape on his shoulders, with a
greatsword longer than you are tall. **Watch the blade:** it brightens while a blow is drawn back and is brightest just before it
falls. That is the moment to hop aside (locked on) and answer with a flurry. The aim of his thrust is set a moment before it comes. A boss bar at the top of the screen shows its health (the mark at 55% is where it
changes) and, under it, its **poise**.

It is meant to be hard. Its blows (each telegraphed by its windup):

| Attack | What to do |
| --- | --- |
| **Sweep** — a wide horizontal cut | block, parry, or step back out of reach |
| **Combo** — sweep, backhand, then an overhead | parry the first blow to stop the rest |
| **Overhead** — a slow, crushing chop; the shield only takes part of it | step to the side, or parry it perfectly |
| **Thrust** — it lunges across the room with the point | block, or step aside |
| **Quake** *(second phase)* — it leaps onto you and a shockwave rolls out from the landing | the wave can't be blocked: **jump over it** |
| **Whirlwind** *(second phase)* — spins towards you, a blow every half second | back away; blocking takes chip damage |

The long blade has a big reach and a big hitbox, which makes it easier to parry: raise the shield just before a blow
lands (a perfect block). Each parry and every hit fills its poise; when the bar is full **its guard breaks**: it drops to
one knee for a few seconds and takes 75% more damage. Poise drains away if you stop hitting it. A parried blow staggers it
and ends a combo. Plate turns bolts (half damage), fire and sword cuts more than stabs.

At 55% health it roars, its blade catches fire, and it fights faster, with the quake and the whirlwind added.
It doesn't flinch and can't lose limbs. With more people it has more health (+70% for each extra player, +35% for each bot).
It leaves a hoard of gold when it falls. The boss bar, the poise, the change at 55% and all this hold for the other two as well.

### The Drowned King

Swollen and grey, in green bronze scales and a crown grown over with coral, with a trident longer than two of you.

| Attack | What to do |
| --- | --- |
| **Sweep** | block, parry, or step back |
| **Thrust**: a long lunge with the trident | block, or step aside: his aim is set a moment before it comes |
| **Tide**: he strikes the floor and a wave rolls across the hall; three of them once he is enraged | it can't be blocked: **jump over it** or step aside |
| **Spouts**: the floor foams in circles round you, a second later water bursts up there | keep moving, stay out of the circles |
| **Call**: drowned men climb out of the floor (up to four at a time) | they fall when he falls; don't let them surround you |

Fire does little to him: he is wet through.

### The Ember Lord

A horned giant of cooled lava with fire in the cracks, and a great iron hammer.

| Attack | What to do |
| --- | --- |
| **Sweep** and **combo** | block, parry, or step back |
| **Hammer**: the floor cracks in a line before him and burns for a while; three lines once he is enraged | step to the side, not back |
| **Breath**: a cone of fire that follows you slowly | run round him, get out of its reach (7 m), or hold up the shield |
| **Charge**: he lowers his horns and runs | step aside at the last moment; **with a wall behind you he knocks himself silly** and his guard breaks |
| **Falling rock** *(enraged)*: burning rocks out of the roof where the floor glows | keep moving, stay out of the circles |

Fire hardly touches him; stabs into the cracks do. He walks through lava.

### Boss rush

**Boss rush** on the start screen (or the *Boss rush* mode in a co-op lobby, for everyone together) drops you in the
Proving Ground with a fixed kit (every weapon, two shields, plenty of ammunition, bandages and tonics) and sends the great foes
at you one after another. Each round it is quicker, hits harder and has 30% more health. Between rounds anyone who fell gets
back up and, from the second round on, a sack of supplies lands in the arena. No hunger or torch fuel to worry about.
It ends when everyone is down; the end screen shows how many rounds you won and your best on this device.
They come in turn: the Golden Knight, the Drowned King, the Ember Lord, then the Knight again.

## Weapons

- **Crossbow** (1): 25 damage, long range, one bolt every 2.5 s: after each shot your free hand draws the string back to the catch and lays in a new bolt. The twang wakes the dead nearby.
  **Fire bolts**: while aiming (hold right click), turn the mouse wheel to switch between plain and fire bolts
  (or press B; phone: the BOLT button). A fire bolt burns on the crossbow, flies slowly enough to follow, brightly lighting the
  walls as it passes, and burns where it lands: about 12 s in a wall, about 5 s on one of the dead (it follows them).
  It hits as hard as a plain bolt, when it gets there. Partners see your fire bolts too. Handy for lighting up a dark
  hall before you walk into it.
- **Sword** (2): 34 damage a slash, 46 a stab, about 2.4 m reach. The blade hits whatever zone you aim at, so a blow to
  the head counts x2.5 like a headshot.
- **Axe** (3): 48 a blow, slower (0.7 s). Good at taking limbs off.
- **Mace** (4): 40 a blow. Plate hardly helps against it, and it shakes the great foes most of the one-handed weapons.
- **Spear** (5, both hands): a thrust of 42 that reaches 3.7 m, further than most of the dead can.
- **Greatsword** (6, both hands): 66 a blow, slow (0.95 s), and one sweep cuts up to three foes.
- **Dagger** (7): 20 a slash, 27 a stab, very quick and light. In one that has not noticed you it does **three times** the damage.
- **Longbow** (8, both hands): 19 a shot, one every 1.15 s, and so quiet that few of the dead hear it. It shoots the
  same bolts and arrows as the crossbow, burning ones too.
- **Bare hands**: 9 a punch, when everything else is gone.
- **Both hands**: with a spear, greatsword or longbow there is no shield. The torch hangs on your belt and still gives light.
- **Picking up and equipping**: the fallen often drop what they fought with; more lies in chests and beside dead adventurers.
  Walk up to it and press F (phone: USE); press again within 5 s to take it in hand. Or open the pack and press Equip.
- **Wear**: every weapon wears out, a little with each blow or shot that lands, and then **breaks** (sword 120 blows, mace 110,
  greatsword, crossbow and longbow 90, axe, spear and dagger 80). The bar under its name shows what is left; you are warned
  near the end, and take up your next weapon by yourself. A shield stands 40 blocks; a perfect block costs it nothing.
  In a deathmatch nothing wears out.
- **Armour**: three places, head, body and legs, mixed as you like. What you wear does not fill the pack, never wears out, and shows on
  your character. Find it in chests, beside dead adventurers and on the fallen; press F (USE) to pick it up (an empty place
  is filled at once, otherwise press again to put it on), or use Put on / Take off in the pack. In a deathmatch there is none.

  | | Head | Body | Legs | All three |
  | --- | --- | --- | --- | --- |
  | Leather | 4% | 8% | 4% | 16% less harm |
  | Mail | 7% | 13% | 7% | 27% less harm, 7% slower |
  | Steel | 11% | 20% | 11% | 42% less harm, 14% slower |

  With a power: **Shadow hood** (the dead notice you from half as far), **Climber's boots** (climbing onto ledges is much faster),
  and one from each great foe: the Golden Knight's **Golden helmet** (perfect blocks are easier), the **Drowned King's greaves** (water does
  not slow you) and the Ember Lord's **Salamander coat** (fire and lava burn half as much; other armour does not help against lava).
- **Shield**: with a one-handed weapon, hold right click (phone: BLOCK). It stops blows from the front: only a fifth of the damage gets through,
  and you walk slower while it is up. Raise it **just before** a blow lands (within 0.3 s) for a perfect block:
  no damage, and the attacker reels back, open to a counter-blow. You can strike while holding it up: the shield
  swings aside for the blow (you are open for that moment) and comes back up after.
- **Slash or stab**: with the shield up, turn the mouse wheel (or press B; phone: SLASH) to pick the stroke of a sword or dagger.
  A **slash** is a wide cut that catches what is a little to either side. A **stab** is a straight thrust: quicker,
  further and harder (46 against 34), but it only hits what is right in front of the point.
- **Peek**: hold Q or E to lean about a metre round a corner (phone: ◁ ▷), standing or crouched. You can shoot while
  leaning; you never lean into a wall. Partners see your character lean.
- **Aim**: hold right click with the crossbow or longbow (phone: hold AIM). The view zooms in, the weapon comes up to your eye,
  the look slows for fine aim and you walk slower.
- **Free aim**: while aiming, small mouse moves shift the weapon (and the aim dot with it) inside a little box
  round the middle of the screen; only when it reaches the edge of the box does the view turn. Shots go where
  the weapon points, not the middle of the screen. Let go and the weapon drifts back to the middle.
  Untick **Free aim** in the pause menu to turn it off.
- **Jump**: Space (phone: JUMP), about a metre. Jump at a ledge while moving forward and, if your hands can reach
  its top, you pull yourself up: onto the sarcophagi in the crypt, or back up the 1.6 m drop from the upper floor.
- **Crouch**: hold Ctrl or C (phone: CROUCH toggles). You move at half speed, but blows land less squarely: 40% less damage.

On PC the game plays fullscreen with the keyboard locked (Chrome and Edge), so Ctrl+W (crouch while walking
forward) reaches the game instead of closing the tab. Turn it off in the pause menu. Other browsers ask before
closing or reloading the tab mid-game, and browser shortcuts like Ctrl+S or Ctrl+D are blocked while you play.

### Duels
From behind (third person) you can fight one foe at a time, up close:

- **Lock on** (**Z** or the middle mouse button; LOCK on the phone): the camera stays on the nearest foe before you, marked with an orange
  arrow, and you circle round it. Shots without aiming go at it. Flick the view sideways for the next foe; press again to let go. When it
  falls, the next one close by is taken.
- **Hop**: locked on, jump with a direction: left or right hops sideways, back flips backwards. Blows and arrows miss you in the air. It
  costs a little stamina. What bursts from the ground still hurts.
- **Flurry**: hop at the very moment a blow comes down, and that foe slows to a crawl for about two seconds (the great foes a little
  less). Strike: you dash up to it and hit twice as fast. In co-op only that foe slows down, not your partners.
- **Whirl**: hold the attack until you are ready, then let go: a blow all round you, at up to eight foes. It takes about a quarter of
  your stamina.

One-handed blows (sword, axe, mace, dagger) come as three recorded strokes in turn when you strike quickly one after another, with the whole
body behind them.

### Climbing
Walk against a rock wall, a cliff or the wall of a stair shaft and keep pushing: after a moment you take hold of it.

- Forward and back climb up and down, left and right go along the wall. **Jump** with a direction leaps (it takes a piece of your
  stamina); jump while hanging still or pulling back, or crouch, lets go.
- The **ring** by the crosshair is your stamina: about 10 seconds of climbing, 28 of hanging still. When it is empty you fall. It fills
  again in 2 to 3 seconds on your feet. Heavy armour and a full pack make you slower; **Climber's boots** make you faster and last longer.
- Ice and polished marble are too smooth. You cannot fight while climbing. The dead cannot follow, but archers and casters still shoot at you.
- **Rock shelves** high on the walls of the great halls carry a chest, with better things than the floor they are on. Climb up beside one
  and you pull yourself onto it. Where they are depends on the expedition.
- Not in the boss rush or the deathmatch. Bots do not climb.

### Hidden rooms and secret passages
Every floor below the graveyard (except the great foes' halls) hides two rooms and usually a passage. Come within a few steps and a cold
draught bends your torch's flame. Look for a **cracked wall** (strike it: mace, axe and greatsword break it in two blows, other weapons in
four), a **loose slab** with a dark line round it (F / USE pushes it, it sinks into the floor) or a **bookcase** out of its place (F / USE).
Behind them: a chest with better things than usual, or a short cut to a far part of the floor. The map shows them only once they are open; the
bag tells how many of the floor's secrets you have found. Partners see everything you open.

### Traps
The tunnels below the graveyard are trapped: 4 traps on floor 2, 8 on the deep floors, none in the great foes' halls. They hurt whoever is
there, monsters too: one that chases you sets them off, so lead it over them.

| Trap | How to spot it | What it does | How to pass |
| --- | --- | --- | --- |
| Spikes | a plate with nine holes | half a second after the click, spikes come up | creep (crouch), jump, or step back at the click |
| Darts | a plate, and holes in the wall beside it | three darts across the plate; a shield towards the holes stops them | the same |
| Loose stone | bits of roof on the floor, a crack above | falls after a moment, once; kills most monsters | do not stand under it |

Bots know where to step.

### Barred treasure rooms
Every floor below the graveyard has a treasure room behind bars. You can see in, but only levers open it: one on floor 2, two on floors 3 to 10,
three deeper down. Each lever hangs on a wall somewhere on that floor under a painted sign (sun, moon, eye, hand, snake, tree, fish, crown).

- **The drawing** by the gate shows the signs, with dots for the order: one dot first. Look at it (F, phone: USE) and you also read where each
  lever is, and they appear on your map as blue diamonds (green once pulled).
- **Pull them in that order** and the gate goes up. In the wrong order they all spring back, and the noise wakes what sleeps nearby.
- The way down is never barred: these rooms are extra.

## The expedition

**Camp.** Before going down, choose what to carry: the crossbow, sword, dagger, shield, bolts and arrows, burning ones,
rations, torches and bandages. The other weapons are found below. Everything has a weight. Up to 28 kg you move freely; above that you
slow down (at 40 kg you are down to 70% speed, and can carry no more). Your last outfit is remembered.

**Floors.** Floor 1 is above ground: **the old graveyard**, a walled hilltop at night under the moon, with crooked
headstones, stone sarcophagi, dead trees and broken walls. Lamps burn at the gate and on the walls; the dead
wander among the graves and bats circle overhead. The way down is inside the domed mausoleum at the top of the path.

**One connected world.** The floors down to the next Gilded Hall lie side by side in one map, each deeper than the last, joined by
stairs you really walk, down and back up whenever you like. Nothing in it is laid out in squares: bending tunnels, round rooms, a deep
shaft with a spiral stair, and on every floor below the crypts one great place in the middle. Nothing loads on the way: the next floor is
built while you walk towards it. What you killed stays dead and what you emptied stays empty when you come back. Only past a great
foe do you leave for the next five floors.

**Rooms.** Every room has its own kind, its own walls and its own light: painted chapels with pews and an altar, ossuaries walled with
skulls, cellars, libraries, prison cells, burial niches, cisterns, columned tombs, black marble treasuries, and in the rock below them
mines, mushroom caves, crystal caves, mossy ruins and buried temples. Corridors have vaulted roofs.

Floor 2 is the old catacombs. Every floor below it is dug anew for each expedition:

| Floor | | Its great place |
| --- | --- | --- |
| 3, 4 | burial tunnels, the crypts | |
| 5 | the Gilded Hall | the Golden Knight |
| 6 | the old mine: timbers, rails, carts | a deep pit |
| 7 | the mushroom caves | a forest of giant mushrooms |
| 8 | the crystal rift | a cleft with water at the bottom and a rock bridge |
| 9 | the drowned caves | a lake with an island |
| 10 | the Drowned Hall | the Drowned King |
| 11 | the bone caves: pale rock, walls and pillars of skulls | a pit of bones |
| 12 | the burning deep: black rock, ember crystals, pools of lava | a lake of fire with a treasure on its island |
| 13 | the frozen caves: ice, icicles, cold light | a frozen lake |
| 14 | the buried city: libraries, chapels, temples, tombs | a great square with an altar on a platform |
| 15 | the Ember Hall, a ring of lava round it | the Ember Lord |
| 16 and deeper | all of these places again (6 to 9 and 11 to 14), in an order of the expedition's own, a hall every fifth floor | |

**Lava burns**: about 14 health a second on Normal while you stand in it, and you wade slowly, so go round or use the bridges.
A jump over its edge is free. The dead and your bots walk round it; the great foes do not mind it.

Every fifth floor is a great foe's hall. Each new floor is larger, with more and tougher dead and fewer wall torches. The
stairs to the next floor start in the east of each floor: just walk down. Behind each great foe is a gate marked with glowing cyan
runes (also cyan on the map), to the next five floors. Stand at it and press F. In co-op nobody goes through it alone: everyone still
standing must be within 7 m of it.

**Treasure and supplies.** Chests, urns and the remains of earlier adventurers hold coins, gems, rings, goblets,
crowns, idols, and supplies: food, bolts, shells, torches, bandages. The dead drop things too. Walk up and press F to
open one; the bag screen shows its contents next to your pack. **Take** moves an item into your pack, or **Take all** (or R) takes everything that fits (supplies
first, then the treasure worth most per kilo). Treasure is heavy: a crown is 1.4 kg and an idol 3 kg, so choose. Bolts
that miss stick in the walls; walk up to one and press F to pull it out (about two in three survive).

**Hunger.** The food bar empties over about 12 minutes, faster when running. Above half you slowly heal; below a
quarter you are hungry; at zero you lose health. Press G to eat a ration.

**Torch.** A torch burns about 6 minutes. When it burns out, a spare is lit from your pack; with none left you are in
the dark (see Hiding in the dark). Putting the torch away (T) saves fuel.

**Lighting a place.** A torch can be set up (N, or *Set up* in the bag): on the wall you face, or in the ground. It burns there for 20 minutes.
Firewood makes a **campfire** (J, or *Light a campfire* in the bag; 15 minutes, needs dry, level ground). Close to it your wounds heal and you do
not get hungry, as long as no foe is after you, and a meal is worth half as much again. Firewood is packed at camp and found on fallen
adventurers and in hidden rooms. But mind: light gives you away. At most 14 such fires burn at once; the oldest goes out first.

**Healing.** Press X for a bandage (+20 health). Tonics (+60) are used from the bag.

**Pack (I).** Shows your pack and its weight. Each item has **Use** (food, bandage, tonic) and **Drop**; stand
next to a partner and **Give** hands it to them. Dropped things lie in a sack anyone can pick up.

**The end.** The expedition ends when everyone is down. The summary shows the deepest floor reached and the treasure
carried; your best run is remembered.

Bots carry no packs: their weapons never run dry. A deathmatch has no packs, hunger or treasure.

## Hiding in the dark

Press T (phone: TORCH) to put your torch away. With it out, the dead see you across a hall and track you wherever
you go. In the dark they only make you out within about 5 m (3 m crouched). Get out of sight and a chasing enemy
gives up after 3 s and stands looking around. Wall torches still light you up if you stand near one. Noise (a
crossbow twang) brings searchers back.


## Controls

The game picks touch controls on phones and tablets and mouse and keyboard on computers. A computer with a touch screen
that gets touch controls switches as soon as the mouse moves on the start screen, and **Controls** on the start screen
switches either way by hand.

| | PC | Phone |
| --- | --- | --- |
| Move | W A S D | Left thumb (push far to run) |
| Run | Shift | |
| Look | Mouse | Drag on the right |
| Shoot / swing | Left click | FIRE / SWING (drag it to aim) |
| Switch weapon | 1 to 8 or mouse wheel | ⇄ button |
| Pick up a weapon; again: take it in hand | F | USE |
| Aim (crossbow, longbow) / raise shield (sword) | Hold right click | Hold AIM / BLOCK |
| Peek round a corner | Hold Q / E | Hold ◁ / ▷ |
| Jump / climb a ledge | Space | JUMP |
| Climb a rock wall | keep walking against it; Space leaps | keep pushing the stick against it; JUMP leaps |
| Crouch | Hold Ctrl (or C) | CROUCH (tap on / off) |
| Torch away / light it | T | TORCH (tap) |
| Fire bolts / plain bolts | Mouse wheel while aiming the crossbow, or B | BOLT |
| Sword: slash / stab | Mouse wheel while holding the shield up, or B | SLASH |
| Lock on to a foe | Z or middle mouse button | LOCK |
| Hop out of the way (locked on) | Space + A, D or S | JUMP + stick left, right or back |
| Whirl | hold the attack, let go | hold SWING, let go |
| First / third person | V | 3RD / 1ST |
| Map on / off | Tab or M | MAP button |
| Open / take / go down the stairs | F | USE |
| Pack | I | BAG |
| Eat a ration | G | |
| Bandage | X | |
| Set up a torch | N | bag: Set up |
| Light a campfire | J | bag: Light a campfire |
| Show hit zones | H | Pause menu |
| Performance overlay | F3 | Pause menu |
| Chat (bots take orders) | Enter | 💬 button |
| Pause | Esc | ❚❚ button |

## Co-op (2 to 8 players)

1. Everyone opens the game and types a name.
2. One player taps **Host a game** and reads out the 4-letter room code.
3. The others type the code and tap **Join**.
4. The host taps **Start together**; guests tap **Enter the catacombs**.

Works over the internet or on the same Wi-Fi. Phones and PCs can play together.

- The dead are shared; each player has their own health. No friendly fire in co-op (see Deathmatch).
- If you go down, a partner standing next to you for 2.5 seconds revives you at half health.
  You lose only when everyone is down.
- Partners appear as hooded figures carrying a torch (it really lights the tunnels), with a name tag and an arrow on the map.
- The host's game runs the skeletons and damage, so the host should keep the game open in front. With many players
  the host does the most work: a PC on a good connection is the best host.
- Up to 8 players, people and bots together. When the room is full of people and bots, a newcomer takes a bot's place
  (it comes back when someone leaves).
- Only the 3 partners nearest you light the tunnels with their torches (the others' torches still burn): a wall can only
  take so many lights, and the wall torches keep theirs.
- **Show where the others are** (under **Game**, chosen by the host): partners' arrows on the map and their name tags
  through walls. On by default in co-op, off in a deathmatch; when off, you only see someone on the map or named when
  they are in sight.
- **Chat**: press Enter (💬 on a phone), type, Enter again. Everyone sees it in the log.

## Bots

Computer-played adventurers who fight beside you, or against you in a deathmatch. Set **Bots** on the start screen
(also in the pause menu) to 1–7, and how well they play: **Easy** (slow to react, misses a lot, rarely blocks),
**Normal** or **Hard** (quick, accurate, aims for heads, blocks most blows). They join a solo game (then **Game** chooses
co-op or a deathmatch against them) or a hosted one (guests see them like any other partner).

## Difficulty

Chosen on the start screen (in co-op the host's choice counts for everyone):

| | Health of the dead | Damage they do |
| --- | --- | --- |
| Easy | ×0.7 | ×0.6 |
| Normal | ×1 | ×1 |
| Hard | ×1.5 | ×1.3 |
| Nightmare | ×2 | ×1.6 |
| **Ultra Nightmare** | **×3** | **×2** |

**Deeper is harder.** On top of that, every floor is a little harder than the one above. The dead grow tougher and hit harder with
every floor (on floor 1 they have 85% of their health and 80% of their strength, floor 4 is about even, floor 9 +25% and +16%,
floor 14 +50% and +38%), there are more of them, their bands are larger, and new kinds join one or two at a time: goblins, spiders
and raiders on floor 2, orc bands and archers on 3, ghouls on 4, armour from 4, brutes and bloaters on 6, necromancers on 7. The
Golden Knight on floor 5 has 1,800 health, the Drowned King on floor 10 2,360, the Ember Lord on floor 15 3,375, and each is quicker than the last.

Health covers every part, so limbs take longer to cut off too, and it applies to the great foes as well (the
Golden Knight of floor 5 has 5,400 health on Ultra Nightmare, before the extra for more players). The difficulty leaves armour as it is.
The difficulty shows at the top right during play and on the end screen. Best records (deepest floor and treasure,
boss-rush rounds) are kept separately for each difficulty, and the start screen shows the ones for the difficulty you pick.

**Friendly fire** (start screen, chosen by the host) decides whether your own side can be hurt in co-op:
**Bots** (the default: a bot's bolt or sword hurts you if you step into it, and yours hurt them), **Everyone**
(players can hurt each other too) or **Off**. A friendly hit does 60% of its damage, never counts as a kill, and
someone knocked down by it is revived as usual. Bots try not to shoot through you, but not always, so don't stand
between a bot and what it is fighting.

Bots carry the crossbow and the sword and shield: they shoot from a distance, back away when the dead get close, switch
to the sword up close, raise the shield when something winds up a blow at them, and revive downed partners. They follow
the nearest person unless told otherwise. Orders go in the chat, to everyone ("bots …", "everyone …") or to one by name:

| Say | They |
| --- | --- |
| bots follow me / Rook come here | follow you (or the person named: "bots follow Son") |
| bots wait here / hold / stay | stay where they are and fight from there |
| bots attack / charge | go after the nearest enemy (in a deathmatch, "attack Dad" hunts Dad) |
| bots explore / search | go looking for the dead that are left |
| bots revive Son / help me | run to a downed partner |
| bots retreat / fall back | fall back to you, fighting only what is close |
| bots free / do what you want | use their own judgement |

Bots live on the host's device: it moves them, aims for them and sends them to everyone.

### Phones

Hold the phone either way: upright, the buttons move into a column on the left and round the right thumb, and the view opens up so
you still see to the sides. **Pause**, **MAP** and the chat button are at the top.

### Monsters with wits

**Monsters** on the start screen (the host's choice) sets how well the living ones work together: *Simple* (each comes straight at you),
*Clever* or *Cunning*. **The dead and the beasts are loners**: skeletons, zombies, ghouls, spiders and the rest each go for you on
their own, at their own pace, and one that wakes does not wake the others. **Goblins, orcs and brutes** fight as a band, and so do
the **raiders, archers and sorcerers** (the two never mix). One that sees you calls the rest, and a pack can:

- **surround** you: a few strike at once (3, or 4 when Cunning), the others circle and take their turn;
- **go round** another way and come from behind while the rest keep you busy;
- **lie in wait** beside the way you will come, or send one out to **lure** you to them;
- **fall back**, when it has lost many, to wake others and return with them.

Fair play: those round you leave the way you came open, a line in the log hints at what they are up to, and on Clever nobody new
is sent behind you when you are badly hurt. The necromancer and the great foes keep their own ways too. It all works without an AI (`js/tactics.js`); an AI model can take over as their leader, see below.

### A local AI as leader of the bots and the monsters

The bots can take their orders from an AI model running on the **host's own computer**, which also talks for them in chat
and understands ordinary sentences ("Rook, stick with Son, and Wren, go and find the rest of them"). The game sends it, every
few seconds and whenever someone says something, a short report in plain words: the mode, everyone's health, what each bot can
see and how far everyone is, and the recent chat. The model answers with an order for each bot (the same orders as in the
table) and sometimes a line to say. The bots' moment-to-moment fighting stays in the game, so a slow model only makes the
orders slow, never the fighting. Nothing goes over the internet: the page talks only to the address you give.

1. Install [Ollama](https://ollama.com) and get a model: `ollama pull llama3.2` (small and quick; `qwen2.5:7b` or
   `llama3.1:8b` follow orders better if the computer has a graphics card with 8 GB or more).
2. Let the game's page use it. On Windows, in a terminal: `setx OLLAMA_ORIGINS "https://vasiliy-droid-tst.github.io"`, then
   quit Ollama from the tray and start it again. (Mac: `launchctl setenv OLLAMA_ORIGINS "https://vasiliy-droid-tst.github.io"`
   and restart Ollama.)
3. In the game (Chrome or Edge): **Bots** → **AI brain…** → **Connect**, pick the model, tick **The AI commands the bots**.
   The browser may ask to allow access to apps on this device: allow it.

The same box has **The AI leads the monsters**: it is then told about the packs (kinds, health, how far you are, what they could do
here) and gives each an order. It never knows more than that, and the two sides are asked separately.

If the game is served from the computer the AI runs on, `python3 tools/play-server.py --key-file FILE` serves the game and passes its
questions on to a llama.cpp server on port 8080 (`--ai` for another address). The game finds it by itself, on a phone too, and
the server's key never reaches the page.

LM Studio works too: start its local server with **Enable CORS** on and use the address `http://localhost:1234/v1`.
Anything that offers the OpenAI chat API (llama.cpp's server, vLLM, LocalAI…) works the same way. If the AI can't be reached,
the bots fall back to the built-in chat orders and the AI box says what went wrong.

## Deathmatch

Before tapping **Start together**, the host picks the game in the lobby:

- **Co-op**: together against the dead (as above).
- **Deathmatch: respawn, first to 10 kills**: players can hurt each other. When you die you come back after
  3 seconds at the spawn point farthest from everyone else, healed. First to 10 kills wins.
- **Deathmatch: last one standing**: no coming back. When you die you watch; the last player alive wins.

The undead are still in the dungeon in both, and they kill players too (no kill credit for them). Every weapon
works on players with the same hit zones as on the undead (head ×2.5, limbs ×0.6). A raised shield facing the
blow takes it like an undead's: a fifth gets through, none on a perfect block. There is no reviving in a
deathmatch. A scoreboard in the top-right shows the kills (crossed out: dead right now), the log says who killed
whom, and the end screen shows everyone's kills and deaths. Your wounds figure shows exactly where you were hit.
  In co-op, pausing does not stop the game.

Connections use WebRTC through [PeerJS](https://peerjs.com/) (MIT): its free public server only
introduces the players, then the game data goes directly between devices (or through PeerJS's relay
when a home router blocks direct connections).

## The depths

On floor 2, at the far end of the crypt a third stair goes down again, to a flooded cavern 4 m under the crypt floor.
Its middle is a black lake: knee-deep at the edges, waist-deep in the middle. Wading slows you down
(and in deep water you can't run), every step splashes, and the dead are slowed by the water too. Torchlight
glints off the ripples. Zombies stand in the water, a drowned eel waits in the deep middle, bats hang over the shore,
and a brute keeps the far shore.

Past the lake a passage leads out of the mountain onto an open **ledge** on the cliff face: a night sky
with stars and a moon, ridge after ridge of mountains, mist in the valley far below and a few village lights.
Cold moonlight falls on the ledge, the wind picks up and the echo of the halls fades as you step out.
A broken lip of rocks runs along the edge, and you can't walk off it. Goblins wait out there.

## Mirrors

Three old gilt mirrors hang in open rooms on floor 2: one where you arrive, one in the room with a skeleton in the middle,
and a great one in the crypt. They reflect the room, the dead, your partners and you: your own body is drawn
only in reflections, never in your view. A mirror only renders its reflection while you stand in front of it
and nearby, so it costs nothing elsewhere.

## Third person

You see yourself from behind, as in an open-world adventure. **V** (**1ST** on the phone, or the box in the pause menu) goes to first
person and back; your choice is remembered on each device.

- **Camera**: you turn it with the mouse or your right thumb. Leave it alone for a moment and it swings round behind you as you run. It
  comes in closer where walls and roofs are near.
- **Moving**: you go the way you push, whichever way the camera looks, and you gather speed and lean into bends.
- **Running** (Shift, or the stick pushed all the way, in any direction) takes stamina, from the same ring as climbing: about 11 seconds
  on a full ring, less in heavy armour. When it is empty you are out of breath until a third of it is back.
- **Blows** go where you push or face, and turn to a foe who is near that way. Blocking, aiming and shooting go where the camera looks;
  aiming pulls the camera in over your right shoulder.

## Players

Choose **Man**, **Woman** or **Dwarf** on the start screen (remembered on each device; partners see your choice, even if you
change it in the lobby). Each player is a hooded adventurer in their colour, with jointed arms and legs that walk, a cloak, a torch
and crossbow or a sword and shield. The weapon not in hand is carried: the sword sheathed at the hip,
the crossbow slung on the back. Partners see each other aim, swing and raise their shields.

The models are sculpted in code: faces with noses, eyes with coloured irises, brows, ears and lips, a beard or a braid,
boots with feet that roll from heel to toe, bracers, gloved hands that close round what they hold, a laced jerkin, and
a cloak in three hinged pieces that swings when you turn, streams when you run and lifts when you jump. The woman has
a long dress with a scooped neckline, a fine chain, a laced bodice, a capelet and gathered sleeves; her skirt is
pushed about by her legs as she walks and its hem swings behind her on turns.
Weapons are modelled piece by piece (lofted stocks and blades, a curved steel prod, leather-wrapped grips, rivets,
iron rims and straps) with grain, leather and brushed-steel surfaces, and each shield is painted in its player's colour.
They are carried low and relaxed, and come up to the shoulder when a partner aims or has just fired.
Walking, the hips sway and drop on the side of the stepping leg, the shoulders turn against them, the arms swing and
the head stays steady. Standing about, players shift their weight from foot to foot, breathe and glance around.
They tuck their legs in a jump and keep their feet on the steps.

Under the clothes is a real skeleton: one continuous skin bends over 19 bones, moved by recorded human movement (standing, walking,
jogging, sprinting, crouching, jumping, landing, falling) that blends with speed and direction. Sideways the hips turn the way you go
while the chest looks ahead. The recordings are from the [Universal Animation Library](https://quaternius.com) by Quaternius (CC0);
`tools/make-anims.py` turns them into `js/anims.js`, and `js/rig.js` mixes them and builds the skin.

The bodies (the players' from the neck down, and every walking monster but the bare bones) are real human
shapes from [MakeHuman](http://www.makehumancommunity.org) (CC0), mixed, dressed and painted by `tools/make-bodies.py` with the
recipes in `tools/body-kinds.py`; it writes `js/bodies.js`, `js/hero-body.js` and the pictures in `img/`. `js/flesh.js` puts a body on
its joints, `js/trims.js` adds what it wears and carries, and `js/moves.js` moves it: recorded walking, blows, wounds and
spells, timed to the fight. The dead let go of their weapons, topple and lie as they fell (`js/ragdoll.js`).

Their heads (faces, necks, eyes, hair) come from [MakeHuman](http://www.makehumancommunity.org)'s free (CC0) human model:
`tools/make-heads.py` mixes two invented faces, paints the skin, grows the beard, lays the braid over the shoulder and
writes `js/heads.js` and `img/`. They blink and glance about. The cloak is one piece of cloth from the neck over the
shoulders to the calves: it swings, streams behind a runner and lies over the arms wherever they go (`drawCloak` in
`js/avatar.js`). Beyond about 12 metres each body switches to a version with a fifth of the triangles.

Everyone (the dead, your partners and you) is drawn at 85% of the modelled size, so the halls feel roomier. Your eye
sits exactly where your character's eyes are, standing, crouched or peeking, so first and third person show the same
place: about 1.38 m up for the man, 1.31 m for the woman and 1.11 m for the dwarf (who is as strong and quick as the others).

## Map

A see-through map in the top-right corner, centred on you. Left and right on the map match left and right
in the 3D view. It only shows tunnels you have seen. Orange dots are torches, red dots are enemies you can see right now
(bright red when awake), and dashed blue lines are ledges you can drop from but not climb.
Water shows blue (darker where it is deep) and the open ledge pale.
Your arrow stays in the middle pointing up and the map turns around you as you look about.
To keep the map still instead, untick **Map turns with you** in the pause menu.

## Graphics quality

Pause menu → **Graphics**: **Low** draws at three quarters of the screen's resolution, without edge smoothing and
with thinner flames and dust (for slower PCs and older phones); **Medium** (the default) is balanced; **High** draws
at up to twice the screen points on sharp (high-density) screens. The choice is remembered on the device. Edge
smoothing switches on or off the next time the game is opened.

## Performance overlay

Press F3 (or tick **Show performance** in the pause menu) when the game feels choppy. It shows the frames per second,
a graph of the last 3 seconds of frames, and where each frame's time goes:

- **logic** (blue): the game's own update, split into player, bots, monsters, rules (revives, drops), effects
  (falling bones, fire) and net. Large when many of the dead are awake.
- **prepare** (yellow): placing the camera, weapons, partners, mirrors and the map.
- **draw** (orange): Babylon preparing the scene for the graphics card, with the number of draw calls and meshes drawn.
- **wait** (grey): the rest of the frame: the graphics card catching up, or the browser busy elsewhere (memory
  clean-up, other tabs). A big grey part with small coloured ones means the graphics card is the limit: try
  **Graphics → Low**.

Below that: how many of the dead are awake, lights, flame and dust particles, stuck bolts, falling bones and players.
Any frame over 50 ms is listed as a hitch, with the part that took longest. The overlay stays on until switched off.

## Run it

Any static web server works. From this folder:

```bash
npx http-server -c-1 -p 8080 .
```

Then open http://localhost:8080. Or turn on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root).
On a phone, use the browser's **Add to Home screen** to install it like an app.

## Code layout

```
index.html, style.css  page, HUD and menus
js/main.js       scene, player, crossbow, HUD, game loop
js/map.js        the level grid (one character per 3 m cell), heights, pathfinding, line of sight
js/free.js       floors without squares: one smooth shape (distance to the walls, floor and roof height everywhere)
js/freeplan.js   floors 1 to 5: graveyard, old catacombs, burial tunnels, crypts, Gilded Hall; monsters, loot, furniture (no Babylon)
js/freedeep.js   floors 6 and deeper: the eight styles, their great places, the halls (no Babylon)
js/freekit.js    what both plans share: digging a floor from the seed, putting things down, the net monsters walk by, who waits there (no Babylon)
js/freemesh.js   builds the rock, walls, stairs, water, pillars, timbers, rails and graves of those floors
js/physics.js    grid collision for the player and skeletons (no Babylon: can run on a co-op host)
js/zones.js      hit-zone damage rules (no Babylon)
js/rig.js        the players' skeleton: mixes the recorded movements, builds the bending skin
js/anims.js      the recorded movements (made by tools/make-anims.py)
js/skeleton.js   the dead: hitboxes, AI, animation, flinching, deaths, falling bones
js/models.js     sculpted skeleton, zombie, goblin, orc and brute models (and the shared rig)
js/humans.js     the raiders, their archers and the sorcerers
js/smooth.js     automatic sharpness: fewer pixels while the game runs slowly (no Babylon)
js/shapes.js     modelling helpers: lathes, tapered limbs, tubes, sculpting, merging meshes per joint
js/avatar.js     the players' adventurer models and their animation
js/gear.js       the weapons, torch and gloved hands, shared by first person and the adventurer models
js/bots.js       computer-played partners: what to fight, where to go, aiming, blocking, chat orders
js/tactics.js    the monsters' pack mind: surround, go round, lie in wait, lure, fetch others
js/brain.js      the optional leader of the bots and the monsters: a local AI model through the OpenAI chat API
js/items.js      everything you can carry: weights, values, the Pack, hunger and torch rules, loot tables
js/floors.js     builds the graveyard and each floor below the old catacombs from the expedition's seed: rooms, tunnels, stairs, the dead, loot
js/rooms.js      the kinds of rooms: their walls, height, light and what stands in them (no Babylon)
js/danger.js     how dangerous each floor is: how many of the dead, which kinds, how tough, how hard they hit (no Babylon)
js/world.js      the boss rush's and the deathmatch's map in squares, and which floor somebody is on (no Babylon)
js/land.js       builds the floor ahead a few milliseconds a frame, and takes down the ones you left
js/props.js      models of the things in the rooms: barrels, bookcases, altars, bars, crystals, mushrooms
js/texgen.js     the rooms' stone, fresco, bone, marble and wood pictures; js/texwork.js works them out in the background
js/loot.js       chest, urn, remains and dropped-sack models
js/perf.js       the performance overlay (F3)
js/bestiary.js   models for the spider, ghoul, archer, bloater, necromancer, bat, drowned eel and armour
js/boss.js       the great foes' fighting: the attacks of all three, poise, guard break and second phase
js/bossfx.js     what they throw at you: marks that burst (water, fire, rock), waves, breath of fire
js/blood.js      sprays, splats, wounds and pools
js/ragdoll.js    ragdolls for the fallen (points and sticks), and kicking them
js/level.js      builds walls (brick, rough earth, wet cave rock), niches, ribs, timber, the graveyard, water, cliffs, decor and torches from the grid
js/duel.js       lock-on, hops, flurry, whirl: the numbers and rules
js/climb.js      climbing: what can be climbed, stamina, rock shelves
js/outside.js    the night outside the ledge: sky, moon, mountains, valley
js/textures.js   procedural stone, rock, earth, cave rock, grass, gravel, ripple, bone, flame, cobweb, wood, leather, metal and cloth textures
js/audio.js      synthesised sound with a stone-hall reverb
vendor/babylon.js  the whole of Babylon.js 9.40.0 and its glTF loader, bundled into one file
tests/zones-test.js  `npm test`: damage rules, map connectivity, collision
tests/danger.js  `gjs -m tests/danger.js`: every floor must be a little harder than the one above
```

To rebuild `vendor/peerjs.js`: `npx esbuild tools/peerjs-entry.js --bundle --format=esm --minify --outfile=vendor/peerjs.js`.
To test co-op without the internet, run a local PeerJS server and add `?peer=127.0.0.1:9000` to the address.

To rebuild `vendor/babylon.js` (for another Babylon version): `tools/build-engine.sh 9.40.0` (Linux, no Node needed), or `npm install`, then `npm run vendor`.
When you change any file, bump `VERSION` in `sw.js` so installed copies update.
