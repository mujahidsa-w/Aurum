-- Heist Harbor: game settings.
-- Change the numbers here to balance the game; every script reads from this file.

local Config = {}

-- Money
Config.StartingMoney = 0
Config.PoliceSalary = 50 -- paid to every officer...
Config.PoliceSalaryInterval = 60 -- ...every this many seconds

-- Arrests and prison
Config.ArrestRange = 10 -- studs between officer and criminal
Config.ArrestCooldown = 1 -- seconds between handcuff clicks
Config.ArrestBaseReward = 50 -- officer gets this plus the criminal's bounty
Config.SentenceSeconds = 60 -- time in prison before release
Config.EscapeHoldSeconds = 8 -- how long to hold E on the escape tunnel
Config.EscapeBounty = 100 -- bounty added when someone breaks out

-- Hideout shop
Config.SpeedBoostPrice = 500
Config.SpeedBoostWalkSpeed = 24 -- normal is 16; lasts until you die

-- Robbery targets. The keys must match part names in Workspace.Map.Targets.
--   Reward   = cash put in your bag
--   Hold     = seconds to hold E
--   Cooldown = seconds before it can be robbed again
-- Bounty gained = half the reward.
Config.Targets = {
	StoreA = { Label = "Corner Store", Reward = 150, Hold = 4, Cooldown = 60 },
	StoreB = { Label = "Mini Mart", Reward = 150, Hold = 4, Cooldown = 60 },
	GasStation = { Label = "Gas Station", Reward = 250, Hold = 5, Cooldown = 90 },
	Jewelry = { Label = "Jewelry Store", Reward = 600, Hold = 8, Cooldown = 150 },
	Bank = { Label = "Harbor Bank Vault", Reward = 1500, Hold = 15, Cooldown = 300 },
}

return Config
