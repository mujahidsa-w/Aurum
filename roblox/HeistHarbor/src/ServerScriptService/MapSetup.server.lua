-- Heist Harbor: map decoration that is easier to make at runtime.
-- Puts text on every sign and runs a slow day/night cycle (street lamps glow at night).

local Lighting = game:GetService("Lighting")

local map = workspace:WaitForChild("Map")
local signs = map:WaitForChild("Signs")

-- Each part in Map.Signs shows its own name as text on its Front face.
local function addSignText(part: BasePart)
	local gui = Instance.new("SurfaceGui")
	gui.Name = "SignText"
	gui.Face = Enum.NormalId.Front
	gui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	gui.PixelsPerStud = 40
	gui.LightInfluence = 0
	gui.Parent = part

	local padding = Instance.new("UIPadding")
	padding.PaddingLeft = UDim.new(0.04, 0)
	padding.PaddingRight = UDim.new(0.04, 0)
	padding.PaddingTop = UDim.new(0.1, 0)
	padding.PaddingBottom = UDim.new(0.1, 0)
	padding.Parent = gui

	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromScale(1, 1)
	label.BackgroundTransparency = 1
	label.Font = Enum.Font.GothamBlack
	label.TextScaled = true
	label.TextColor3 = Color3.new(1, 1, 1)
	label.TextStrokeTransparency = 0.5
	label.Text = part.Name
	label.Parent = gui
end

for _, part in signs:GetChildren() do
	if part:IsA("BasePart") then
		addSignText(part)
	end
end

-- Lighting
Lighting.ClockTime = 14
Lighting.Brightness = 2.5
Lighting.OutdoorAmbient = Color3.fromRGB(140, 140, 150)
Lighting.GlobalShadows = true

if not Lighting:FindFirstChildOfClass("Atmosphere") then
	local atmosphere = Instance.new("Atmosphere")
	atmosphere.Density = 0.25
	atmosphere.Haze = 1
	atmosphere.Color = Color3.fromRGB(200, 215, 230)
	atmosphere.Parent = Lighting
end

-- One full day every 10 minutes.
local DAY_LENGTH_SECONDS = 600
local STEP = 0.25
task.spawn(function()
	while true do
		Lighting.ClockTime = (Lighting.ClockTime + 24 * STEP / DAY_LENGTH_SECONDS) % 24
		task.wait(STEP)
	end
end)
