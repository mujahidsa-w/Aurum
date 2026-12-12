-- Heist Harbor: main server script.
-- Teams, robberies, loot, arrests, prison, the hideout shop, police pay and saving money.

local Players = game:GetService("Players")
local Teams = game:GetService("Teams")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")

local Config = require(ReplicatedStorage:WaitForChild("Config"))

local Map = workspace:WaitForChild("Map")
local Markers = Map:WaitForChild("Markers")
local Targets = Map:WaitForChild("Targets")
local Interact = Map:WaitForChild("Interact")

local GREEN = Color3.fromRGB(90, 220, 120)
local RED = Color3.fromRGB(255, 90, 90)
local BLUE = Color3.fromRGB(110, 170, 255)
local YELLOW = Color3.fromRGB(255, 210, 80)

---------------------------------------------------------------------------
-- Teams
---------------------------------------------------------------------------
local function makeTeam(name: string, color: string): Team
	local team = Teams:FindFirstChild(name) :: Team?
	if not team then
		team = Instance.new("Team")
		team.Name = name
	end
	assert(team)
	team.TeamColor = BrickColor.new(color)
	team.AutoAssignable = false
	team.Parent = Teams
	return team
end

local PoliceTeam = makeTeam("Police", "Bright blue")
local CriminalTeam = makeTeam("Criminals", "Bright orange")
local PrisonerTeam = makeTeam("Prisoners", "New Yeller")

---------------------------------------------------------------------------
-- Remotes (client <-> server messages)
---------------------------------------------------------------------------
local remotes = Instance.new("Folder")
remotes.Name = "Remotes"

local function makeRemote(name: string): RemoteEvent
	local remote = Instance.new("RemoteEvent")
	remote.Name = name
	remote.Parent = remotes
	return remote
end

local ChooseTeam = makeRemote("ChooseTeam")
local Notify = makeRemote("Notify")
remotes.Parent = ReplicatedStorage

local function notify(player: Player, text: string, color: Color3?)
	Notify:FireClient(player, text, color or Color3.new(1, 1, 1))
end

local function notifyTeam(team: Team, text: string, color: Color3?)
	for _, player in team:GetPlayers() do
		notify(player, text, color)
	end
end

local function notifyAll(text: string, color: Color3?)
	Notify:FireAllClients(text, color or Color3.new(1, 1, 1))
end

---------------------------------------------------------------------------
-- Money and saving
-- Saving only works in a published game with "Enable Studio Access to API
-- Services" turned on (Game Settings > Security). Without it the game still
-- runs; money just isn't kept between visits.
---------------------------------------------------------------------------
local moneyStore: DataStore? = nil
do
	local ok, result = pcall(function()
		return DataStoreService:GetDataStore("HeistHarbor_Money_v1")
	end)
	if ok then
		moneyStore = result
	else
		warn("[HeistHarbor] DataStore unavailable, money will not be saved:", result)
	end
end

local function getMoney(player: Player): IntValue?
	local stats = player:FindFirstChild("leaderstats")
	return stats and stats:FindFirstChild("Money") :: IntValue?
end

local function addMoney(player: Player, amount: number)
	local money = getMoney(player)
	if money then
		money.Value += amount
	end
end

local function loadMoney(player: Player): number
	if not moneyStore then
		return Config.StartingMoney
	end
	local ok, value = pcall(function()
		return moneyStore:GetAsync("user_" .. player.UserId)
	end)
	if ok then
		player:SetAttribute("DataLoaded", true)
		if typeof(value) == "number" then
			return value
		end
	else
		warn("[HeistHarbor] Could not load money for", player.Name, value)
	end
	return Config.StartingMoney
end

local function saveMoney(player: Player)
	-- Never overwrite saved money if loading failed for this player.
	if not moneyStore or not player:GetAttribute("DataLoaded") then
		return
	end
	local money = getMoney(player)
	if not money then
		return
	end
	local amount = money.Value
	local ok, err = pcall(function()
		moneyStore:SetAsync("user_" .. player.UserId, amount)
	end)
	if not ok then
		warn("[HeistHarbor] Could not save money for", player.Name, err)
	end
end

---------------------------------------------------------------------------
-- Spawning
---------------------------------------------------------------------------
local function markerCFrame(name: string): CFrame
	local marker = Markers:FindFirstChild(name)
	if marker and marker:IsA("BasePart") then
		return marker.CFrame
	end
	warn("[HeistHarbor] Missing marker", name)
	return CFrame.new(0, 10, 0)
end

local function teleport(character: Model, cframe: CFrame)
	local root = character:WaitForChild("HumanoidRootPart", 5)
	if root then
		local offset = Vector3.new(math.random(-5, 5), 4, math.random(-5, 5))
		character:PivotTo(cframe + offset)
	end
end

local function spawnMarkerFor(player: Player): string?
	if player.Neutral then
		return nil -- not chosen yet: use the SpawnLocation in the park
	elseif player.Team == PoliceTeam then
		return "Spawn_Police"
	elseif player.Team == PrisonerTeam then
		return "Spawn_Prison"
	elseif player.Team == CriminalTeam then
		return "Spawn_Criminal"
	end
	return nil
end

---------------------------------------------------------------------------
-- Arrests
---------------------------------------------------------------------------
local lastCuff: { [Player]: number } = {}

local function arrest(criminal: Player, officer: Player)
	local bounty = criminal:GetAttribute("Bounty") or 0
	local reward = Config.ArrestBaseReward + bounty
	addMoney(officer, reward)

	criminal:SetAttribute("Bag", 0)
	criminal:SetAttribute("Bounty", 0)
	criminal:SetAttribute("Sentence", Config.SentenceSeconds)
	criminal.Team = PrisonerTeam
	criminal:LoadCharacter()

	notify(officer, ("You arrested %s! +$%d"):format(criminal.DisplayName, reward), GREEN)
	notify(
		criminal,
		("Arrested by %s! Serve %d seconds or find the escape tunnel in the yard."):format(
			officer.DisplayName,
			Config.SentenceSeconds
		),
		RED
	)
	notifyAll(("🚔 %s was arrested by %s"):format(criminal.DisplayName, officer.DisplayName), BLUE)
end

local function tryArrest(officer: Player)
	if officer.Team ~= PoliceTeam then
		return
	end
	local now = os.clock()
	if lastCuff[officer] and now - lastCuff[officer] < Config.ArrestCooldown then
		return
	end
	lastCuff[officer] = now

	local character = officer.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then
		return
	end

	local closest: Player? = nil
	local closestDistance = Config.ArrestRange
	for _, player in CriminalTeam:GetPlayers() do
		local theirCharacter = player.Character
		local theirRoot = theirCharacter and theirCharacter:FindFirstChild("HumanoidRootPart") :: BasePart?
		local humanoid = theirCharacter and theirCharacter:FindFirstChildOfClass("Humanoid")
		local wanted = (player:GetAttribute("Bounty") or 0) > 0
		if theirRoot and humanoid and humanoid.Health > 0 and wanted then
			local distance = (theirRoot.Position - root.Position).Magnitude
			if distance <= closestDistance then
				closest = player
				closestDistance = distance
			end
		end
	end

	if closest then
		arrest(closest, officer)
	else
		notify(officer, "No wanted criminal close enough. Get closer!", YELLOW)
	end
end

local function giveHandcuffs(player: Player)
	local backpack = player:WaitForChild("Backpack", 5)
	if not backpack or backpack:FindFirstChild("Handcuffs") then
		return
	end

	local tool = Instance.new("Tool")
	tool.Name = "Handcuffs"
	tool.ToolTip = "Click next to a wanted criminal to arrest them"
	tool.CanBeDropped = false
	tool.RequiresHandle = true

	local handle = Instance.new("Part")
	handle.Name = "Handle"
	handle.Size = Vector3.new(0.4, 0.4, 1.6)
	handle.Color = Color3.fromRGB(170, 170, 180)
	handle.Material = Enum.Material.Metal
	handle.CanCollide = false
	handle.Parent = tool

	tool.Activated:Connect(function()
		tryArrest(player)
	end)
	tool.Parent = backpack
end

---------------------------------------------------------------------------
-- Players joining and leaving
---------------------------------------------------------------------------
local function onCharacterAdded(player: Player, character: Model)
	local markerName = spawnMarkerFor(player)
	task.delay(0.1, function()
		if markerName and character.Parent then
			teleport(character, markerCFrame(markerName))
		end
	end)

	local humanoid = character:WaitForChild("Humanoid") :: Humanoid
	humanoid.WalkSpeed = 16
	humanoid.Died:Connect(function()
		-- Dying drops whatever loot you were carrying.
		if (player:GetAttribute("Bag") or 0) > 0 then
			player:SetAttribute("Bag", 0)
			notify(player, "You died and dropped your loot!", RED)
		end
	end)

	if player.Team == PoliceTeam then
		task.defer(giveHandcuffs, player)
	end
end

local function onPlayerAdded(player: Player)
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	local money = Instance.new("IntValue")
	money.Name = "Money"
	money.Value = loadMoney(player)
	money.Parent = leaderstats
	leaderstats.Parent = player

	player:SetAttribute("Bag", 0) -- stolen cash not yet stashed
	player:SetAttribute("Bounty", 0) -- how wanted you are
	player:SetAttribute("Sentence", 0) -- seconds left in prison
	player.Neutral = true

	player.CharacterAdded:Connect(function(character)
		onCharacterAdded(player, character)
	end)
	if player.Character then
		onCharacterAdded(player, player.Character)
	end
end

for _, player in Players:GetPlayers() do
	task.spawn(onPlayerAdded, player)
end
Players.PlayerAdded:Connect(onPlayerAdded)

Players.PlayerRemoving:Connect(function(player)
	lastCuff[player] = nil
	saveMoney(player)
end)

game:BindToClose(function()
	for _, player in Players:GetPlayers() do
		task.spawn(saveMoney, player)
	end
	task.wait(3)
end)

---------------------------------------------------------------------------
-- Choosing a side
---------------------------------------------------------------------------
ChooseTeam.OnServerEvent:Connect(function(player: Player, choice: unknown)
	if player.Team == PrisonerTeam and not player.Neutral then
		notify(player, "You can't change sides while in prison!", RED)
		return
	end

	if choice == "Police" then
		if player.Team == PoliceTeam and not player.Neutral then
			return
		end
		if (player:GetAttribute("Bounty") or 0) > 0 then
			notify(player, "Wanted criminals can't join the police. Lose your bounty first!", RED)
			return
		end
		local police = #PoliceTeam:GetPlayers()
		local others = #CriminalTeam:GetPlayers() + #PrisonerTeam:GetPlayers()
		if police > 0 and police >= others + 1 then
			notify(player, "Too many police right now. Try being a criminal!", YELLOW)
			return
		end
		player.Team = PoliceTeam
	elseif choice == "Criminals" then
		if player.Team == CriminalTeam and not player.Neutral then
			return
		end
		player.Team = CriminalTeam
	else
		return
	end

	player.Neutral = false
	player:SetAttribute("Bag", 0)
	player:LoadCharacter()

	if player.Team == PoliceTeam then
		notify(player, "You're on duty! Use your handcuffs on wanted criminals (red outline).", BLUE)
	else
		notify(player, "Fresh out of prison with no cash. Rob stores, then stash the loot at the harbor hideout!", YELLOW)
	end
end)

---------------------------------------------------------------------------
-- Robberies
---------------------------------------------------------------------------
local function makeBillboard(part: BasePart, text: string): TextLabel
	local gui = Instance.new("BillboardGui")
	gui.Name = "Status"
	gui.Size = UDim2.fromOffset(220, 56)
	gui.StudsOffset = Vector3.new(0, 4, 0)
	gui.MaxDistance = 90
	gui.Adornee = part
	gui.Parent = part

	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.GothamBold
	label.TextScaled = true
	label.TextColor3 = Color3.new(1, 1, 1)
	label.TextStrokeTransparency = 0.3
	label.Text = text
	label.Parent = gui
	return label
end

for name, settings in Config.Targets do
	local part = Targets:FindFirstChild(name)
	if not part or not part:IsA("BasePart") then
		warn("[HeistHarbor] Missing robbery target part:", name)
		continue
	end

	local originalColor = part.Color
	local status = makeBillboard(part, settings.Label .. "\n$" .. settings.Reward)
	local ready = true

	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = "Rob"
	prompt.ObjectText = settings.Label .. " ($" .. settings.Reward .. ")"
	prompt.HoldDuration = settings.Hold
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt.Parent = part

	prompt.Triggered:Connect(function(player)
		if not ready then
			return
		end
		if player.Team ~= CriminalTeam or player.Neutral then
			notify(player, "Only criminals can rob this!", YELLOW)
			return
		end

		ready = false
		prompt.Enabled = false
		part.Color = RED

		local bag = (player:GetAttribute("Bag") or 0) + settings.Reward
		local bounty = (player:GetAttribute("Bounty") or 0) + math.floor(settings.Reward / 2)
		player:SetAttribute("Bag", bag)
		player:SetAttribute("Bounty", bounty)

		notify(player, ("+$%d in your bag! Get to the hideout at the harbor before the cops catch you."):format(settings.Reward), GREEN)
		notifyTeam(PoliceTeam, ("🚨 %s is being robbed by %s!"):format(settings.Label, player.DisplayName), RED)

		task.spawn(function()
			for secondsLeft = settings.Cooldown, 1, -1 do
				status.Text = ("%s\nClosed %ds"):format(settings.Label, secondsLeft)
				task.wait(1)
			end
			status.Text = settings.Label .. "\n$" .. settings.Reward
			part.Color = originalColor
			prompt.Enabled = true
			ready = true
		end)
	end)
end

---------------------------------------------------------------------------
-- Hideout: stash loot and buy a speed boost
---------------------------------------------------------------------------
local function makePrompt(partName: string, action: string, object: string, hold: number): ProximityPrompt?
	local part = Interact:FindFirstChild(partName)
	if not part then
		warn("[HeistHarbor] Missing interact part:", partName)
		return nil
	end
	makeBillboard(part :: BasePart, object)
	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = action
	prompt.ObjectText = object
	prompt.HoldDuration = hold
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt.Parent = part
	return prompt
end

local stashPrompt = makePrompt("LootDrop", "Stash loot", "Hideout Stash", 1)
if stashPrompt then
	stashPrompt.Triggered:Connect(function(player)
		if player.Team ~= CriminalTeam or player.Neutral then
			notify(player, "This is the criminals' hideout!", YELLOW)
			return
		end
		local bag = player:GetAttribute("Bag") or 0
		if bag <= 0 then
			notify(player, "Your bag is empty. Go rob something!", YELLOW)
			return
		end
		player:SetAttribute("Bag", 0)
		addMoney(player, bag)
		notify(player, ("Stashed $%d. It's safe now!"):format(bag), GREEN)
	end)
end

local shopPrompt = makePrompt("SpeedShop", "Buy", ("Speed Boost $%d"):format(Config.SpeedBoostPrice), 0.5)
if shopPrompt then
	shopPrompt.Triggered:Connect(function(player)
		local character = player.Character
		local humanoid = character and character:FindFirstChildOfClass("Humanoid")
		local money = getMoney(player)
		if not humanoid or not money then
			return
		end
		if humanoid.WalkSpeed >= Config.SpeedBoostWalkSpeed then
			notify(player, "You already have a speed boost.", YELLOW)
			return
		end
		if money.Value < Config.SpeedBoostPrice then
			notify(player, ("You need $%d."):format(Config.SpeedBoostPrice), RED)
			return
		end
		money.Value -= Config.SpeedBoostPrice
		humanoid.WalkSpeed = Config.SpeedBoostWalkSpeed
		notify(player, "Speed boost bought! It lasts until you die.", GREEN)
	end)
end

---------------------------------------------------------------------------
-- Prison: sentence countdown and the escape tunnel
---------------------------------------------------------------------------
local function release(player: Player)
	player:SetAttribute("Sentence", 0)
	player.Team = CriminalTeam
	player:LoadCharacter()
	notify(player, "Sentence served. You're free... for now.", GREEN)
end

local tunnelPrompt = makePrompt("EscapeTunnel", "Escape", "Loose Grate", Config.EscapeHoldSeconds)
if tunnelPrompt then
	tunnelPrompt.Triggered:Connect(function(player)
		if player.Team ~= PrisonerTeam or player.Neutral then
			return
		end
		player:SetAttribute("Sentence", 0)
		player:SetAttribute("Bounty", (player:GetAttribute("Bounty") or 0) + Config.EscapeBounty)
		player.Team = CriminalTeam
		local character = player.Character
		if character then
			teleport(character, markerCFrame("EscapeExit"))
		end
		notify(player, "You escaped! The police are looking for you.", YELLOW)
		notifyTeam(PoliceTeam, ("🚨 %s escaped from prison!"):format(player.DisplayName), RED)
	end)
end

task.spawn(function()
	while true do
		task.wait(1)
		for _, player in PrisonerTeam:GetPlayers() do
			local left = (player:GetAttribute("Sentence") or 0) - 1
			if left <= 0 then
				release(player)
			else
				player:SetAttribute("Sentence", left)
			end
		end
	end
end)

---------------------------------------------------------------------------
-- Police salary and autosave
---------------------------------------------------------------------------
task.spawn(function()
	while true do
		task.wait(Config.PoliceSalaryInterval)
		for _, player in PoliceTeam:GetPlayers() do
			if not player.Neutral then
				addMoney(player, Config.PoliceSalary)
				notify(player, ("Paycheck: +$%d"):format(Config.PoliceSalary), BLUE)
			end
		end
	end
end)

task.spawn(function()
	while true do
		task.wait(120)
		for _, player in Players:GetPlayers() do
			task.spawn(saveMoney, player)
		end
	end
end)
