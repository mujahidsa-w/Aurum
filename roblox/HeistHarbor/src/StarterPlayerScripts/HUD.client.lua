-- Heist Harbor: on-screen interface.
-- Side picker, money / bag / bounty panel, notifications, and red outlines on
-- wanted criminals that only police can see.

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local player = Players.LocalPlayer
local Remotes = ReplicatedStorage:WaitForChild("Remotes")
local ChooseTeam = Remotes:WaitForChild("ChooseTeam") :: RemoteEvent
local Notify = Remotes:WaitForChild("Notify") :: RemoteEvent

local DARK = Color3.fromRGB(20, 22, 30)
local WHITE = Color3.new(1, 1, 1)

local gui = Instance.new("ScreenGui")
gui.Name = "HeistHUD"
gui.ResetOnSpawn = false
gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
gui.Parent = player:WaitForChild("PlayerGui")

local function round(instance: GuiObject, radius: number?)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, radius or 10)
	corner.Parent = instance
end

local function makeLabel(parent: Instance, text: string, size: UDim2, position: UDim2, textSize: number?): TextLabel
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = size
	label.Position = position
	label.Font = Enum.Font.GothamBold
	label.TextColor3 = WHITE
	label.TextSize = textSize or 18
	label.TextXAlignment = Enum.TextXAlignment.Left
	label.Text = text
	label.Parent = parent
	return label
end

---------------------------------------------------------------------------
-- Stats panel (top left, under the Roblox menu buttons)
---------------------------------------------------------------------------
local panel = Instance.new("Frame")
panel.Name = "Stats"
panel.BackgroundColor3 = DARK
panel.BackgroundTransparency = 0.25
panel.Size = UDim2.fromOffset(230, 132)
panel.Position = UDim2.fromOffset(12, 56)
panel.Parent = gui
round(panel)

local padding = Instance.new("UIPadding")
padding.PaddingLeft = UDim.new(0, 12)
padding.PaddingTop = UDim.new(0, 8)
padding.Parent = panel

local teamLabel = makeLabel(panel, "Choose a side", UDim2.new(1, -12, 0, 24), UDim2.fromOffset(0, 0), 20)
local moneyLabel = makeLabel(panel, "💵 $0", UDim2.new(1, -12, 0, 24), UDim2.fromOffset(0, 28))
local bagLabel = makeLabel(panel, "💰 Bag: $0", UDim2.new(1, -12, 0, 24), UDim2.fromOffset(0, 52))
local bountyLabel = makeLabel(panel, "⭐ Bounty: 0", UDim2.new(1, -12, 0, 24), UDim2.fromOffset(0, 76))
local sentenceLabel = makeLabel(panel, "", UDim2.new(1, -12, 0, 24), UDim2.fromOffset(0, 100))
sentenceLabel.TextColor3 = Color3.fromRGB(255, 220, 90)

---------------------------------------------------------------------------
-- Side picker
---------------------------------------------------------------------------
local picker = Instance.new("Frame")
picker.Name = "TeamPicker"
picker.AnchorPoint = Vector2.new(0.5, 0.5)
picker.Position = UDim2.fromScale(0.5, 0.5)
picker.Size = UDim2.fromOffset(460, 250)
picker.BackgroundColor3 = DARK
picker.BackgroundTransparency = 0.1
picker.Parent = gui
round(picker, 16)

local title = makeLabel(picker, "HEIST HARBOR", UDim2.new(1, 0, 0, 50), UDim2.fromOffset(0, 12), 34)
title.TextXAlignment = Enum.TextXAlignment.Center
title.Font = Enum.Font.GothamBlack

local subtitle = makeLabel(picker, "Pick your side", UDim2.new(1, 0, 0, 24), UDim2.fromOffset(0, 60), 18)
subtitle.TextXAlignment = Enum.TextXAlignment.Center
subtitle.TextColor3 = Color3.fromRGB(190, 190, 200)

local function makeSideButton(text: string, info: string, color: Color3, x: number, choice: string)
	local button = Instance.new("TextButton")
	button.Size = UDim2.fromOffset(190, 120)
	button.Position = UDim2.fromOffset(x, 100)
	button.BackgroundColor3 = color
	button.AutoButtonColor = true
	button.Text = ""
	button.Parent = picker
	round(button, 12)

	local name = makeLabel(button, text, UDim2.new(1, 0, 0, 40), UDim2.fromOffset(0, 18), 26)
	name.TextXAlignment = Enum.TextXAlignment.Center
	name.Font = Enum.Font.GothamBlack

	local detail = makeLabel(button, info, UDim2.new(1, -16, 0, 50), UDim2.fromOffset(8, 60), 14)
	detail.TextXAlignment = Enum.TextXAlignment.Center
	detail.TextWrapped = true
	detail.Font = Enum.Font.Gotham

	button.Activated:Connect(function()
		ChooseTeam:FireServer(choice)
	end)
end

makeSideButton("🦹 CRIMINAL", "Rob stores and the bank. Stash loot at the harbor hideout.", Color3.fromRGB(215, 120, 40), 30, "Criminals")
makeSideButton("👮 POLICE", "Answer robbery alerts. Arrest wanted criminals for rewards.", Color3.fromRGB(45, 100, 210), 240, "Police")

local changeButton = Instance.new("TextButton")
changeButton.Name = "ChangeSide"
changeButton.Size = UDim2.fromOffset(230, 32)
changeButton.Position = UDim2.fromOffset(12, 196)
changeButton.BackgroundColor3 = DARK
changeButton.BackgroundTransparency = 0.25
changeButton.Font = Enum.Font.GothamBold
changeButton.TextSize = 16
changeButton.TextColor3 = WHITE
changeButton.Text = "Change side"
changeButton.Parent = gui
round(changeButton, 8)

changeButton.Activated:Connect(function()
	picker.Visible = not picker.Visible
end)

---------------------------------------------------------------------------
-- Notifications (top right)
---------------------------------------------------------------------------
local feed = Instance.new("Frame")
feed.Name = "Notifications"
feed.BackgroundTransparency = 1
feed.AnchorPoint = Vector2.new(1, 0)
feed.Position = UDim2.new(1, -12, 0, 56)
feed.Size = UDim2.fromOffset(380, 400)
feed.Parent = gui

local layout = Instance.new("UIListLayout")
layout.Padding = UDim.new(0, 6)
layout.HorizontalAlignment = Enum.HorizontalAlignment.Right
layout.SortOrder = Enum.SortOrder.LayoutOrder
layout.Parent = feed

local order = 0
Notify.OnClientEvent:Connect(function(text: string, color: Color3)
	order += 1
	local item = Instance.new("TextLabel")
	item.LayoutOrder = order
	item.AutomaticSize = Enum.AutomaticSize.Y
	item.Size = UDim2.new(1, 0, 0, 0)
	item.BackgroundColor3 = DARK
	item.BackgroundTransparency = 0.2
	item.Font = Enum.Font.GothamBold
	item.TextSize = 16
	item.TextWrapped = true
	item.TextColor3 = color or WHITE
	item.TextXAlignment = Enum.TextXAlignment.Left
	item.Text = text
	item.Parent = feed
	round(item, 8)

	local itemPadding = Instance.new("UIPadding")
	itemPadding.PaddingLeft = UDim.new(0, 10)
	itemPadding.PaddingRight = UDim.new(0, 10)
	itemPadding.PaddingTop = UDim.new(0, 8)
	itemPadding.PaddingBottom = UDim.new(0, 8)
	itemPadding.Parent = item

	-- Keep at most 6 messages on screen.
	local items = {}
	for _, child in feed:GetChildren() do
		if child:IsA("TextLabel") then
			table.insert(items, child)
		end
	end
	table.sort(items, function(a, b)
		return a.LayoutOrder < b.LayoutOrder
	end)
	for i = 1, #items - 6 do
		items[i]:Destroy()
	end

	task.delay(6, function()
		if item.Parent then
			local fade = TweenInfo.new(0.5)
			TweenService:Create(item, fade, { BackgroundTransparency = 1, TextTransparency = 1 }):Play()
			task.wait(0.5)
			item:Destroy()
		end
	end)
end)

---------------------------------------------------------------------------
-- Refresh loop: stats, picker visibility and wanted outlines
---------------------------------------------------------------------------
local lastNeutral = true
local lastTeam: Team? = nil

local function updateHighlights()
	local iAmPolice = not player.Neutral and player.Team ~= nil and player.Team.Name == "Police"
	for _, other in Players:GetPlayers() do
		local character = other.Character
		if other ~= player and character then
			local wanted = iAmPolice
				and not other.Neutral
				and other.Team ~= nil
				and other.Team.Name == "Criminals"
				and (other:GetAttribute("Bounty") or 0) > 0
			local highlight = character:FindFirstChild("WantedHighlight")
			if wanted and not highlight then
				local newHighlight = Instance.new("Highlight")
				newHighlight.Name = "WantedHighlight"
				newHighlight.FillColor = Color3.fromRGB(255, 40, 40)
				newHighlight.FillTransparency = 0.6
				newHighlight.OutlineColor = Color3.fromRGB(255, 80, 80)
				newHighlight.DepthMode = Enum.HighlightDepthMode.AlwaysOnTop
				newHighlight.Parent = character
			elseif not wanted and highlight then
				highlight:Destroy()
			end
		end
	end
end

while true do
	local stats = player:FindFirstChild("leaderstats")
	local money = stats and stats:FindFirstChild("Money")
	moneyLabel.Text = "💵 $" .. (money and money.Value or 0)
	bagLabel.Text = "💰 Bag: $" .. (player:GetAttribute("Bag") or 0)
	bountyLabel.Text = "⭐ Bounty: " .. (player:GetAttribute("Bounty") or 0)

	local sentence = player:GetAttribute("Sentence") or 0
	sentenceLabel.Text = if sentence > 0 then ("⛓ Prison: %ds"):format(sentence) else ""

	if player.Neutral or not player.Team then
		teamLabel.Text = "Choose a side"
		teamLabel.TextColor3 = WHITE
	else
		teamLabel.Text = player.Team.Name
		teamLabel.TextColor3 = player.Team.TeamColor.Color
	end

	-- Hide the picker whenever the player lands on a (new) side.
	if not player.Neutral and (lastNeutral or player.Team ~= lastTeam) then
		picker.Visible = false
	end
	lastNeutral = player.Neutral
	lastTeam = player.Team
	changeButton.Visible = not player.Neutral

	updateHighlights()
	task.wait(0.25)
end
