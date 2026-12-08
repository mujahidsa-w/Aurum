class_name Shop
## The gun store: what it sells, where its counter is, and who may buy.
## Shared by the server (which takes the cash) and the players (who see
## the store). Paid in city cash, which robbers make from gold and cops from
## arrests; what is bought is kept on the server with the player's record.

const ITEMS := ["ak", "armor"]
const COUNTER_RANGE := 2.6


static func item_name(item: String) -> String:
	return "Body armour" if item == "armor" else str(Weapons.gun(item).name)


static func price(item: String) -> int:
	return Weapons.ARMOR_PRICE if item == "armor" else int(Weapons.gun(item).price)


static func describe(item: String) -> String:
	if item == "armor":
		return "Takes the first %d damage of every fight. Lost when used up." % Weapons.MAX_ARMOR
	var g := Weapons.gun(item)
	return "%d damage · %d rounds · %s · reaches %d m" % [int(g.damage), int(g.mag),
			"automatic" if g.auto else "one shot a click", int(g.range)]


## The middle of the store, on the floor.
static func store_center() -> Vector3:
	return CityLayout.block_center(CityLayout.GUN_STORE) + Vector3(0, CityLayout.CURB, -12.0)


## Where customers stand, in front of the counter.
static func counter() -> Vector3:
	return store_center() + Vector3(0, 0, 1.7)


static func at_counter(pos: Vector3) -> bool:
	var c := counter()
	return Vector2(pos.x - c.x, pos.z - c.z).length() < COUNTER_RANGE and absf(pos.y - c.y) < 1.5


## Can this player buy `item` now? "" if yes, otherwise the reason.
static func can_buy(p: Dictionary, item: String) -> String:
	if not ITEMS.has(item):
		return "Not sold here."
	if p.is_empty() or not at_counter(p.get("pos", Vector3.INF)):
		return "Go to the gun store counter."
	if p.get("jailed", false) or p.get("down", false) or int(p.get("car", -1)) >= 0:
		return "Not now."
	if item == "armor":
		if int(p.get("armor", 0)) >= Weapons.MAX_ARMOR:
			return "Your armour is already full."
	elif Weapons.owned(p).has(item):
		return "You already have it."
	if int(p.get("cash", 0)) < price(item):
		return "Not enough cash."
	return ""
