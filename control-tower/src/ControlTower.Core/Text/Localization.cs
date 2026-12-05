using System.Globalization;
using ControlTower.Core.Domain;

namespace ControlTower.Core.Text;

/// <summary>
/// Every word the Control Tower itself renders to a user (placeholders, status words, system messages), in the mandate's
/// language. Georgian strings live here and in agent/src/gaia_agent/providers/scripted.py; both want a native speaker's
/// review before real users see them. Dates are formatted by hand so they don't depend on the host's ICU data.
/// </summary>
public static class Loc
{
    private static readonly string[] DaysKa = ["კვირა", "ორშაბათი", "სამშაბათი", "ოთხშაბათი", "ხუთშაბათი", "პარასკევი", "შაბათი"];
    private static readonly string[] MonthsKa = ["იანვარი", "თებერვალი", "მარტი", "აპრილი", "მაისი", "ივნისი", "ივლისი", "აგვისტო", "სექტემბერი", "ოქტომბერი", "ნოემბერი", "დეკემბერი"];

    public static string Money(decimal v, bool ka) => v.ToString("0.00", CultureInfo.InvariantCulture) + (ka ? " ლარი" : " GEL");

    public static string Date(DateOnly d, bool ka) => ka
        ? $"{DaysKa[(int)d.DayOfWeek]}, {d.Day} {MonthsKa[d.Month - 1]}"
        : d.ToString("dddd d MMMM", CultureInfo.InvariantCulture);

    public static string Term(int months, bool ka) => ka ? $"{months} თვე" : $"{months} months";

    public static readonly IReadOnlyDictionary<int, string> InstallmentWordsKa = new Dictionary<int, string>
    {
        [0] = "ელოდება მომხმარებლის შესვლას",
        [1] = "მუშავდება",
        [2] = "ბანკმა დაამტკიცა, მომხმარებელს ჯერ ხელი არ მოუწერია",
        [3] = "ვადა გაუვიდა",
        [4] = "მომხმარებელმა გააუქმა",
        [5] = "ხელმოწერილია, ელოდება მაღაზიის დადასტურებას",
        [6] = "ბანკმა უარი თქვა",
        [7] = "მაღაზიამ გააუქმა",
        [8] = "სესხი გაცემულია",
        [9] = "გაცემა მოლოდინშია: გაგზავნამდე გადაამოწმეთ ბანკთან",
        [10] = "ხელშეკრულებას ხელახლა უნდა მოეწეროს",
        [11] = "საჭიროა შემოსავლის დოკუმენტები",
        [12] = "შემოსავლის დოკუმენტები განიხილება",
        [13] = "შემოსავლის დოკუმენტები უარყოფილია",
    };

    public static string Installment(int code, bool ka) =>
        ka ? (InstallmentWordsKa.TryGetValue(code, out var w) ? w : $"უცნობი სტატუსი {code}") : InstallmentStatuses.Describe(code);

    public static string NotConfirmed(bool ka) => ka ? "TBC-ს ჯერ არ დაუდასტურებია" : "not confirmed by TBC yet";
    public static string ConfirmedByTbc(bool ka) => ka ? "დადასტურებულია TBC-ის მიერ" : "confirmed by TBC";

    /// <summary>A card payment's verified status in words. <paramref name="detail"/> is the gateway's note (decline reason).</summary>
    public static string Payment(string status, string? detail, bool ka)
    {
        var reason = detail is not null && detail.Contains("insufficient funds", StringComparison.OrdinalIgnoreCase)
            ? (ka ? " (არასაკმარისი თანხა)" : " (insufficient funds)") : "";
        return status switch
        {
            nameof(PaymentStatus.Approved) => ka ? "გადახდილია, დადასტურებულია TBC-ის მიერ" : "paid, confirmed by TBC",
            nameof(PaymentStatus.Declined) => (ka ? "ბანკმა უარყო" : "declined by the bank") + reason,
            nameof(PaymentStatus.Processing) or nameof(PaymentStatus.Created) => ka ? "მუშავდება TBC-ში" : "still processing at TBC",
            nameof(PaymentStatus.Reversed) => ka ? "თანხა დაბრუნებულია, დადასტურებულია TBC-ის მიერ" : "refunded, confirmed by TBC",
            nameof(PaymentStatus.Expired) => ka ? "ვადა გაუვიდა" : "expired",
            _ => status.ToLowerInvariant(),
        };
    }

    // ---- system messages the Control Tower sends itself (not written by the agent)

    public static string OutOfStockCancelled(bool ka) => ka
        ? "პროდუქტი მარაგში აღარ არის, ამიტომ განვადების განაცხადი გაუქმდა. თანხა არ ჩამოგეჭრათ."
        : "The item went out of stock, so the installment application was cancelled. You have not been charged.";

    public static string TotalMismatchCancelled(bool ka) => ka
        ? "განაცხადის ჯამი არ ემთხვევა მაღაზიის მიერ ხელმოწერილ შეკვეთას, ამიტომ განაცხადი გაუქმდა, სანამ თანხა გადაირიცხებოდა."
        : "The application total no longer matched the order the shop signed, so the application was cancelled before any money moved.";

    public static string TermsMismatchCancelled(string approved, string expected, bool ka) => ka
        ? $"TBC-მ განსხვავებული პირობები დაამტკიცა ({approved}; თქვენი წესები: {expected}), ამიტომ განაცხადი გაუქმდა, სანამ თანხა გადაირიცხებოდა."
        : $"TBC approved different terms ({approved}; your mandate: {expected}), so the application was cancelled before any money moved.";

    public static string DisputeOpened(string product, string merchant, bool ka) => ka
        ? $"თქვენი მოთხოვნა ({product}) გადაეგზავნა მაღაზიას: {merchant}. პასუხს აქ ნახავთ."
        : $"Your return request for {product} was sent to {merchant}. You will see their answer here.";

    public static string Refunded(string amount, string product, bool simulated, bool ka) => ka
        ? $"მაღაზიამ დაადასტურა დაბრუნება. {amount} დაგიბრუნდათ ({product})." + (simulated ? " (სიმულაცია)" : "")
        : $"The merchant accepted the return. {amount} was refunded for {product}." + (simulated ? " (simulated)" : "");

    public static string DisputeRejected(string merchant, bool ka) => ka
        ? $"{merchant}-მა დაბრუნება არ დაადასტურა. საქმე TBC-ის დავების გუნდს გადაეცა."
        : $"{merchant} did not accept the return. The case went to TBC's disputes team.";
    // Georgian: please have a native speaker check the wording.
    public static string SigningPrompt(bool ka) => ka
        ? "მოაწერეთ ხელი განვადებას TBC-ის დაცულ ფანჯარაში. ხელის მოწერა მხოლოდ თქვენ შეგიძლიათ."
        : "Sign your installment in TBC's secure window. Only you can sign it.";
}
