using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace WebLab3.Data.Migrations
{
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261201100000_SeedDefaultTypeHouses")]
    public partial class SeedDefaultTypeHouses : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                IF NOT EXISTS (SELECT 1 FROM [TypeHouses])
                BEGIN
                    SET IDENTITY_INSERT [TypeHouses] ON;
                    INSERT INTO [TypeHouses] ([Id], [Name])
                    VALUES
                        (1, N'Квартира'),
                        (2, N'Будинок'),
                        (3, N'Комерційна нерухомість');
                    SET IDENTITY_INSERT [TypeHouses] OFF;
                END
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                IF NOT EXISTS (SELECT 1 FROM [Objects] WHERE [TypeHouseId] IN (1, 2, 3))
                BEGIN
                    DELETE FROM [TypeHouses]
                    WHERE [Id] IN (1, 2, 3)
                      AND [Name] IN (N'Квартира', N'Будинок', N'Комерційна нерухомість');
                END
                """);
        }
    }
}
